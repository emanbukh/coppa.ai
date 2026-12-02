-- Phase 3: document review/approval workflow and full-text knowledge base.

-- ===========================================================================
-- A. Review workflow
-- ===========================================================================
alter table public.documents add column submitted_by uuid references auth.users (id);
alter table public.documents add column submitted_at timestamptz;
alter table public.documents add column approved_version integer;
alter table public.documents add column approved_by uuid references auth.users (id);
alter table public.documents add column approved_at timestamptz;

create table public.document_reviews (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions (id) on delete cascade,
  document_id uuid not null,
  version integer not null,
  actor_id uuid references auth.users (id) on delete set null,
  decision text not null check (decision in ('submitted', 'withdrawn', 'approved', 'changes_requested', 'comment')),
  comment text check (comment is null or char_length(comment) <= 4000),
  created_at timestamptz not null default now(),
  foreign key (document_id, institution_id) references public.documents (id, institution_id) on delete cascade
);
create index document_reviews_document_idx on public.document_reviews (document_id, created_at);
alter table public.document_reviews enable row level security;
-- Read by members; written only through the workflow functions below (no insert/update/delete policies).
create policy document_reviews_select on public.document_reviews for select to authenticated
  using (public.is_member(institution_id));

-- Status and approval columns may only change inside the workflow functions.
create or replace function public.guard_document_workflow()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if (new.status is distinct from old.status
      or new.approved_version is distinct from old.approved_version
      or new.approved_by is distinct from old.approved_by
      or new.approved_at is distinct from old.approved_at
      or new.submitted_by is distinct from old.submitted_by
      or new.submitted_at is distinct from old.submitted_at)
     and coalesce(current_setting('coursefile.workflow', true), '') <> 'on' then
    raise exception 'document status changes must go through the review workflow' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger documents_workflow_guard before update on public.documents
  for each row execute function public.guard_document_workflow();

-- Same rule as the documents_update policy.
create or replace function public.can_edit_document(p_doc uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.documents d
    where d.id = p_doc and (
      (d.created_by = auth.uid() and public.has_role(d.institution_id, array['owner','admin','qa_officer','programme_leader','lecturer']::public.app_role[]))
      or public.has_role(d.institution_id, array['owner','admin','qa_officer','programme_leader']::public.app_role[])
    )
  );
$$;
revoke all on function public.can_edit_document(uuid) from public;
grant execute on function public.can_edit_document(uuid) to authenticated;

-- New versions: locked while in review; editing an approved document returns it to draft.
create or replace function public.document_version_workflow()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  st public.record_status;
begin
  select status into st from public.documents where id = new.document_id;
  if st = 'in_review' then
    raise exception 'This document is under review. Withdraw it before editing.' using errcode = 'P0001';
  end if;
  if st = 'approved' then
    perform set_config('coursefile.workflow', 'on', true);
    update public.documents set status = 'draft' where id = new.document_id;
    perform set_config('coursefile.workflow', 'off', true);
  end if;
  return new;
end;
$$;
create trigger document_versions_workflow before insert on public.document_versions
  for each row execute function public.document_version_workflow();

create or replace function public.submit_document(p_doc uuid, p_comment text default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  d public.documents%rowtype;
begin
  select * into d from public.documents where id = p_doc for update;
  if not found or not public.is_member(d.institution_id) then
    raise exception 'document not found' using errcode = 'P0002';
  end if;
  if not public.can_edit_document(p_doc) then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  if d.status <> 'draft' then
    raise exception 'Only draft documents can be submitted for review.' using errcode = 'P0001';
  end if;
  perform set_config('coursefile.workflow', 'on', true);
  update public.documents set status = 'in_review', submitted_by = auth.uid(), submitted_at = now() where id = p_doc;
  perform set_config('coursefile.workflow', 'off', true);
  insert into public.document_reviews (institution_id, document_id, version, actor_id, decision, comment)
  values (d.institution_id, d.id, d.current_version, auth.uid(), 'submitted', nullif(trim(p_comment), ''));
end;
$$;

create or replace function public.withdraw_document(p_doc uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  d public.documents%rowtype;
begin
  select * into d from public.documents where id = p_doc for update;
  if not found or not public.is_member(d.institution_id) then
    raise exception 'document not found' using errcode = 'P0002';
  end if;
  if not (d.submitted_by = auth.uid() or public.can_edit_document(p_doc)) then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  if d.status <> 'in_review' then
    raise exception 'Only documents under review can be withdrawn.' using errcode = 'P0001';
  end if;
  perform set_config('coursefile.workflow', 'on', true);
  update public.documents set status = 'draft' where id = p_doc;
  perform set_config('coursefile.workflow', 'off', true);
  insert into public.document_reviews (institution_id, document_id, version, actor_id, decision)
  values (d.institution_id, d.id, d.current_version, auth.uid(), 'withdrawn');
end;
$$;

-- Reviewers: owner/admin/qa_officer/programme_leader. Separation of duties: authors and submitters cannot approve.
create or replace function public.review_document(p_doc uuid, p_decision text, p_comment text default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  d public.documents%rowtype;
  note text := nullif(trim(coalesce(p_comment, '')), '');
begin
  if p_decision not in ('approved', 'changes_requested') then
    raise exception 'invalid decision' using errcode = '22023';
  end if;
  select * into d from public.documents where id = p_doc for update;
  if not found or not public.is_member(d.institution_id) then
    raise exception 'document not found' using errcode = 'P0002';
  end if;
  if not public.has_role(d.institution_id, array['owner','admin','qa_officer','programme_leader']::public.app_role[]) then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  if d.status <> 'in_review' then
    raise exception 'Only documents under review can be reviewed.' using errcode = 'P0001';
  end if;
  if d.created_by = auth.uid() or d.submitted_by = auth.uid() then
    raise exception 'You cannot review a document you wrote or submitted.' using errcode = 'P0001';
  end if;
  if p_decision = 'changes_requested' and note is null then
    raise exception 'Explain the changes you are requesting.' using errcode = 'P0001';
  end if;
  perform set_config('coursefile.workflow', 'on', true);
  if p_decision = 'approved' then
    update public.documents
    set status = 'approved', approved_version = d.current_version, approved_by = auth.uid(), approved_at = now()
    where id = p_doc;
  else
    update public.documents set status = 'draft' where id = p_doc;
  end if;
  perform set_config('coursefile.workflow', 'off', true);
  insert into public.document_reviews (institution_id, document_id, version, actor_id, decision, comment)
  values (d.institution_id, d.id, d.current_version, auth.uid(), p_decision, note);
end;
$$;

create or replace function public.comment_document(p_doc uuid, p_comment text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  d public.documents%rowtype;
  note text := nullif(trim(coalesce(p_comment, '')), '');
begin
  select * into d from public.documents where id = p_doc;
  if not found or not public.is_member(d.institution_id) then
    raise exception 'document not found' using errcode = 'P0002';
  end if;
  if note is null then
    raise exception 'Comment is empty.' using errcode = 'P0001';
  end if;
  insert into public.document_reviews (institution_id, document_id, version, actor_id, decision, comment)
  values (d.institution_id, d.id, d.current_version, auth.uid(), 'comment', note);
end;
$$;

revoke all on function public.submit_document(uuid, text) from public;
revoke all on function public.withdraw_document(uuid) from public;
revoke all on function public.review_document(uuid, text, text) from public;
revoke all on function public.comment_document(uuid, text) from public;
grant execute on function public.submit_document(uuid, text) to authenticated;
grant execute on function public.withdraw_document(uuid) to authenticated;
grant execute on function public.review_document(uuid, text, text) to authenticated;
grant execute on function public.comment_document(uuid, text) to authenticated;

-- ===========================================================================
-- B. Knowledge base (Postgres full-text search; embeddings optional, ADR-012)
-- ===========================================================================
create table public.knowledge_sources (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 300),
  file_name text not null check (char_length(file_name) between 1 and 255),
  mime_type text not null check (mime_type in (
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'text/plain',
    'text/markdown'
  )),
  size_bytes integer not null check (size_bytes > 0 and size_bytes <= 10485760),
  storage_path text not null unique,
  status text not null default 'queued' check (status in ('queued', 'processing', 'ready', 'failed')),
  error text,
  chunk_count integer not null default 0,
  uploaded_by uuid not null references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, institution_id),
  check (split_part(storage_path, '/', 1) = institution_id::text and split_part(storage_path, '/', 2) = 'knowledge')
);
create index knowledge_sources_institution_idx on public.knowledge_sources (institution_id, created_at desc);
create trigger knowledge_sources_touch before update on public.knowledge_sources for each row execute function public.touch_updated_at();

alter table public.knowledge_sources enable row level security;
create policy knowledge_sources_select on public.knowledge_sources for select to authenticated
  using (public.is_member(institution_id));
create policy knowledge_sources_insert on public.knowledge_sources for insert to authenticated
  with check (
    uploaded_by = auth.uid()
    and status = 'queued' and chunk_count = 0 and error is null
    and public.has_role(institution_id, array['owner','admin','qa_officer']::public.app_role[])
  );
create policy knowledge_sources_delete on public.knowledge_sources for delete to authenticated
  using (public.has_role(institution_id, array['owner','admin','qa_officer']::public.app_role[]));
-- Status/chunk updates are performed by the worker (service role) only.

alter table public.knowledge_chunks add column source_id uuid;
alter table public.knowledge_chunks add constraint knowledge_chunks_source_same_tenant
  foreign key (source_id, institution_id) references public.knowledge_sources (id, institution_id) on delete cascade;
alter table public.knowledge_chunks
  add column tsv tsvector generated always as (to_tsvector('simple', content)) stored;
create index knowledge_chunks_tsv_idx on public.knowledge_chunks using gin (tsv);

-- Full-text search within one institution. SECURITY INVOKER: RLS still applies.
create or replace function public.search_knowledge(p_institution uuid, p_query text, p_limit integer default 5)
returns table (chunk_id uuid, source_id uuid, title text, content text, rank real)
language sql stable security invoker set search_path = ''
as $$
  with q as (select websearch_to_tsquery('simple', coalesce(p_query, '')) as query)
  select c.id, s.id, s.title, c.content, ts_rank_cd(c.tsv, q.query) as rank
  from public.knowledge_chunks c
  join public.knowledge_sources s on s.id = c.source_id and s.institution_id = c.institution_id
  cross join q
  where c.institution_id = p_institution
    and s.status = 'ready'
    and c.tsv @@ q.query
  order by rank desc, c.chunk_index
  limit least(greatest(coalesce(p_limit, 5), 1), 20);
$$;
revoke all on function public.search_knowledge(uuid, text, integer) from public;
grant execute on function public.search_knowledge(uuid, text, integer) to authenticated;

-- Knowledge files: readable by members (existing policy); deletable by QA/admin/owner.
create policy documents_bucket_delete on storage.objects for delete to authenticated
  using (
    bucket_id = 'documents'
    and (storage.foldername(name))[2] = 'knowledge'
    and public.try_uuid((storage.foldername(name))[1]) is not null
    and public.has_role(public.try_uuid((storage.foldername(name))[1]), array['owner','admin','qa_officer']::public.app_role[])
  );
