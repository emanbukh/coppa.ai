-- Phase 3 security review fixes (docs/SECURITY.md § Review log, P3-F1 … P3-F3).

-- ===========================================================================
-- P3-F1 (HIGH): unreviewed content could be marked approved by moving current_version.
-- current_version is now owned by the database: it advances only when a new version row is
-- inserted (strictly sequential), and is protected by the workflow guard like status.
-- Also closes: documents could be INSERTED with status/approval columns pre-set.
-- ===========================================================================
create or replace function public.guard_document_workflow()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if coalesce(current_setting('coursefile.workflow', true), '') = 'on' then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.status <> 'draft' or new.current_version <> 0
       or new.approved_version is not null or new.approved_by is not null or new.approved_at is not null
       or new.submitted_by is not null or new.submitted_at is not null then
      raise exception 'new documents start as empty drafts' using errcode = '42501';
    end if;
    return new;
  end if;
  if new.status is distinct from old.status
     or new.current_version is distinct from old.current_version
     or new.approved_version is distinct from old.approved_version
     or new.approved_by is distinct from old.approved_by
     or new.approved_at is distinct from old.approved_at
     or new.submitted_by is distinct from old.submitted_by
     or new.submitted_at is distinct from old.submitted_at then
    raise exception 'document status and versions change only through the review workflow' using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger documents_workflow_guard on public.documents;
create trigger documents_workflow_guard before insert or update on public.documents
  for each row execute function public.guard_document_workflow();

-- Existing rows created by the app with current_version already set remain valid; new rows start at 0.
alter table public.documents alter column current_version set default 0;

create or replace function public.document_version_workflow()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  d public.documents%rowtype;
begin
  select * into d from public.documents where id = new.document_id for update;
  if d.status = 'in_review' then
    raise exception 'This document is under review. Withdraw it before editing.' using errcode = 'P0001';
  end if;
  if new.version <> d.current_version + 1 then
    raise exception 'A newer version was saved concurrently (expected v%). Reload before saving.', d.current_version + 1
      using errcode = '40001';
  end if;
  perform set_config('coursefile.workflow', 'on', true);
  update public.documents
  set current_version = new.version,
      status = case when d.status = 'approved' then 'draft'::public.record_status else d.status end
  where id = new.document_id;
  perform set_config('coursefile.workflow', 'off', true);
  return new;
end;
$$;

-- Reviewers approve the exact version they read; it must exist and be current.
-- P3-F3 (MEDIUM): anyone who wrote ANY version is excluded from reviewing it.
drop function public.review_document(uuid, text, text);
create or replace function public.review_document(p_doc uuid, p_version integer, p_decision text, p_comment text default null)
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
  if p_version is distinct from d.current_version
     or not exists (select 1 from public.document_versions v where v.document_id = p_doc and v.version = p_version) then
    raise exception 'The document changed since you opened it. Reload and review the current version.' using errcode = '40001';
  end if;
  if d.created_by = auth.uid() or d.submitted_by = auth.uid()
     or exists (select 1 from public.document_versions v where v.document_id = p_doc and v.created_by = auth.uid()) then
    raise exception 'You cannot review a document you wrote, edited or submitted.' using errcode = 'P0001';
  end if;
  if p_decision = 'changes_requested' and note is null then
    raise exception 'Explain the changes you are requesting.' using errcode = 'P0001';
  end if;
  perform set_config('coursefile.workflow', 'on', true);
  if p_decision = 'approved' then
    update public.documents
    set status = 'approved', approved_version = p_version, approved_by = auth.uid(), approved_at = now()
    where id = p_doc;
  else
    update public.documents set status = 'draft' where id = p_doc;
  end if;
  perform set_config('coursefile.workflow', 'off', true);
  insert into public.document_reviews (institution_id, document_id, version, actor_id, decision, comment)
  values (d.institution_id, d.id, p_version, auth.uid(), p_decision, note);
end;
$$;
revoke all on function public.review_document(uuid, integer, text, text) from public;
grant execute on function public.review_document(uuid, integer, text, text) to authenticated;

-- ===========================================================================
-- P3-F2 (HIGH): storage_path traversal let the service-role worker read other tenants' objects.
-- The path must be exactly <institution>/knowledge/<id>-<safe name>, with no '..'.
-- ===========================================================================
alter table public.knowledge_sources add constraint knowledge_sources_path_exact check (
  storage_path ~ '^[0-9a-f-]{36}/knowledge/[0-9a-f-]{36}-[A-Za-z0-9_][A-Za-z0-9_.-]{0,99}$'
  and position('..' in storage_path) = 0
  and split_part(storage_path, '/', 1) = institution_id::text
  and starts_with(split_part(storage_path, '/', 3), id::text || '-')
);
