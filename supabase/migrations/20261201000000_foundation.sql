-- coursefile.ai foundation schema
-- Multi-tenant (institution-scoped) data model with Row Level Security on every table.
-- See docs/DATABASE.md for the entity overview and docs/SECURITY.md for the RLS model.

create extension if not exists pgcrypto;
create extension if not exists vector with schema extensions;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type public.app_role as enum (
  'owner',            -- institution owner, full control incl. billing & deletion
  'admin',            -- institution administrator, manages members & settings
  'qa_officer',       -- quality assurance: verifies rulesets/templates, approves documents
  'programme_leader', -- manages programmes & courses, approves course documents
  'lecturer',         -- creates and edits course documents
  'viewer'            -- read-only
);

create type public.record_status as enum ('draft', 'in_review', 'approved', 'archived');
create type public.ruleset_status as enum ('draft_unverified', 'verified', 'retired');
create type public.message_role as enum ('user', 'assistant', 'system');
create type public.job_status as enum ('queued', 'running', 'succeeded', 'failed');

-- ---------------------------------------------------------------------------
-- Core tenancy
-- ---------------------------------------------------------------------------
create table public.institutions (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 200),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) between 2 and 64),
  created_by uuid not null references auth.users (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text,
  email text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.app_role not null default 'lecturer',
  created_at timestamptz not null default now(),
  unique (institution_id, user_id)
);
create index memberships_user_idx on public.memberships (user_id);

-- ---------------------------------------------------------------------------
-- Authorisation helpers (SECURITY DEFINER to avoid recursive RLS on memberships)
-- ---------------------------------------------------------------------------
create or replace function public.is_member(target_institution uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m
    where m.institution_id = target_institution and m.user_id = auth.uid()
  );
$$;

create or replace function public.has_role(target_institution uuid, allowed public.app_role[])
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m
    where m.institution_id = target_institution
      and m.user_id = auth.uid()
      and m.role = any (allowed)
  );
$$;

revoke all on function public.is_member(uuid) from public;
revoke all on function public.has_role(uuid, public.app_role[]) from public;
grant execute on function public.is_member(uuid) to authenticated;
grant execute on function public.has_role(uuid, public.app_role[]) to authenticated;

-- Create an institution and make the caller its owner atomically.
create or replace function public.create_institution(p_name text, p_slug text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  new_id uuid;
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  insert into public.institutions (name, slug, created_by)
  values (p_name, p_slug, auth.uid())
  returning id into new_id;
  insert into public.memberships (institution_id, user_id, role)
  values (new_id, auth.uid(), 'owner');
  return new_id;
end;
$$;
revoke all on function public.create_institution(text, text) from public;
grant execute on function public.create_institution(text, text) to authenticated;

-- Profile row for each new auth user.
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data ->> 'full_name', null))
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Academic structure
-- ---------------------------------------------------------------------------
create table public.programmes (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions (id) on delete cascade,
  code text not null,
  name text not null,
  level text, -- e.g. Diploma, Bachelor; validated in app against the active ruleset
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (institution_id, code)
);

create table public.programme_outcomes (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions (id) on delete cascade,
  programme_id uuid not null references public.programmes (id) on delete cascade,
  code text not null,        -- e.g. PLO1
  statement text not null,
  domain text,               -- learning-outcome domain/cluster key from the active ruleset
  created_at timestamptz not null default now(),
  unique (programme_id, code)
);

create table public.courses (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions (id) on delete cascade,
  programme_id uuid references public.programmes (id) on delete set null,
  code text not null,
  name text not null,
  credits numeric(4, 1) check (credits is null or credits > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (institution_id, code)
);

create table public.course_outcomes (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions (id) on delete cascade,
  course_id uuid not null references public.courses (id) on delete cascade,
  code text not null,        -- e.g. CLO1
  statement text not null,
  taxonomy_level text,       -- e.g. C3, P2, A2
  created_at timestamptz not null default now(),
  unique (course_id, code)
);

create table public.clo_plo_mappings (
  institution_id uuid not null references public.institutions (id) on delete cascade,
  clo_id uuid not null references public.course_outcomes (id) on delete cascade,
  plo_id uuid not null references public.programme_outcomes (id) on delete cascade,
  primary key (clo_id, plo_id)
);

-- ---------------------------------------------------------------------------
-- Versioned academic rules & templates
-- institution_id NULL = platform-wide (readable by all authenticated users, writable only by service role)
-- ---------------------------------------------------------------------------
create table public.academic_rulesets (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid references public.institutions (id) on delete cascade,
  key text not null,                 -- e.g. 'mqa-coursefile'
  version text not null,             -- semver
  status public.ruleset_status not null default 'draft_unverified',
  source_reference text not null,    -- citation of the authoritative source document
  rules jsonb not null,
  verified_by uuid references auth.users (id),
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  unique nulls not distinct (institution_id, key, version),
  check ((status = 'verified') = (verified_at is not null))
);

create table public.templates (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid references public.institutions (id) on delete cascade,
  doc_type text not null,            -- 'table4' | 'lesson_plan' | 'course_outline' | ...
  version text not null,
  status public.ruleset_status not null default 'draft_unverified',
  ruleset_id uuid references public.academic_rulesets (id),
  definition jsonb not null,
  created_at timestamptz not null default now(),
  unique nulls not distinct (institution_id, doc_type, version)
);

-- ---------------------------------------------------------------------------
-- Documents
-- ---------------------------------------------------------------------------
create table public.documents (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions (id) on delete cascade,
  course_id uuid references public.courses (id) on delete set null,
  doc_type text not null,
  title text not null check (char_length(title) between 1 and 300),
  status public.record_status not null default 'draft',
  current_version integer not null default 0,
  created_by uuid not null references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index documents_institution_idx on public.documents (institution_id, updated_at desc);

create table public.document_versions (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents (id) on delete cascade,
  institution_id uuid not null references public.institutions (id) on delete cascade,
  version integer not null check (version > 0),
  content jsonb not null,            -- Tiptap/ProseMirror JSON
  template_id uuid references public.templates (id),
  ruleset_id uuid references public.academic_rulesets (id),
  created_by uuid not null references auth.users (id),
  created_at timestamptz not null default now(),
  unique (document_id, version)
);

-- ---------------------------------------------------------------------------
-- AI conversations
-- ---------------------------------------------------------------------------
create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  agent_id text not null check (agent_id in ('jarvis','jebat','kasturi','lekir','bendahara','lekiu','tuah')),
  title text not null default 'New conversation',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index conversations_user_idx on public.conversations (user_id, updated_at desc);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  institution_id uuid not null references public.institutions (id) on delete cascade,
  role public.message_role not null,
  agent_id text,
  content text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index messages_conversation_idx on public.messages (conversation_id, created_at);

-- ---------------------------------------------------------------------------
-- Knowledge base (RAG) — embedding dimension fixed at 1024; see ADR-007
-- ---------------------------------------------------------------------------
create table public.knowledge_chunks (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions (id) on delete cascade,
  source_path text not null,
  chunk_index integer not null,
  content text not null,
  embedding extensions.vector(1024),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (institution_id, source_path, chunk_index)
);
create index knowledge_chunks_embedding_idx on public.knowledge_chunks
  using hnsw (embedding extensions.vector_cosine_ops);

-- ---------------------------------------------------------------------------
-- Background jobs & audit
-- ---------------------------------------------------------------------------
create table public.jobs (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions (id) on delete cascade,
  type text not null,
  status public.job_status not null default 'queued',
  payload jsonb not null default '{}'::jsonb,
  result jsonb,
  error text,
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.audit_logs (
  id bigint generated always as identity primary key,
  institution_id uuid references public.institutions (id) on delete cascade,
  actor_id uuid references auth.users (id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index audit_logs_institution_idx on public.audit_logs (institution_id, created_at desc);

-- updated_at triggers
create trigger institutions_touch before update on public.institutions for each row execute function public.touch_updated_at();
create trigger profiles_touch before update on public.profiles for each row execute function public.touch_updated_at();
create trigger programmes_touch before update on public.programmes for each row execute function public.touch_updated_at();
create trigger courses_touch before update on public.courses for each row execute function public.touch_updated_at();
create trigger documents_touch before update on public.documents for each row execute function public.touch_updated_at();
create trigger conversations_touch before update on public.conversations for each row execute function public.touch_updated_at();
create trigger jobs_touch before update on public.jobs for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.institutions enable row level security;
alter table public.profiles enable row level security;
alter table public.memberships enable row level security;
alter table public.programmes enable row level security;
alter table public.programme_outcomes enable row level security;
alter table public.courses enable row level security;
alter table public.course_outcomes enable row level security;
alter table public.clo_plo_mappings enable row level security;
alter table public.academic_rulesets enable row level security;
alter table public.templates enable row level security;
alter table public.documents enable row level security;
alter table public.document_versions enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.knowledge_chunks enable row level security;
alter table public.jobs enable row level security;
alter table public.audit_logs enable row level security;

-- institutions: members read; owner/admin update; creation only via create_institution()
create policy institutions_select on public.institutions for select to authenticated
  using (public.is_member(id));
create policy institutions_update on public.institutions for update to authenticated
  using (public.has_role(id, array['owner','admin']::public.app_role[]))
  with check (public.has_role(id, array['owner','admin']::public.app_role[]));

-- profiles: self read/update; co-members can read
create policy profiles_select on public.profiles for select to authenticated
  using (
    id = auth.uid() or exists (
      select 1 from public.memberships mine
      join public.memberships theirs on theirs.institution_id = mine.institution_id
      where mine.user_id = auth.uid() and theirs.user_id = profiles.id
    )
  );
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- memberships: members read; owner/admin manage. Admins cannot grant 'owner'.
create policy memberships_select on public.memberships for select to authenticated
  using (public.is_member(institution_id));
create policy memberships_insert on public.memberships for insert to authenticated
  with check (
    public.has_role(institution_id, array['owner']::public.app_role[])
    or (public.has_role(institution_id, array['admin']::public.app_role[]) and role <> 'owner')
  );
create policy memberships_update on public.memberships for update to authenticated
  using (public.has_role(institution_id, array['owner','admin']::public.app_role[]))
  with check (
    public.has_role(institution_id, array['owner']::public.app_role[])
    or (public.has_role(institution_id, array['admin']::public.app_role[]) and role <> 'owner')
  );
create policy memberships_delete on public.memberships for delete to authenticated
  using (
    public.has_role(institution_id, array['owner']::public.app_role[])
    or (public.has_role(institution_id, array['admin']::public.app_role[]) and role <> 'owner')
  );

-- Academic structure: members read; programme leaders and above write.
do $$
declare t text;
begin
  foreach t in array array['programmes','programme_outcomes','courses','course_outcomes','clo_plo_mappings'] loop
    execute format('create policy %1$s_select on public.%1$s for select to authenticated using (public.is_member(institution_id))', t);
    execute format($p$create policy %1$s_write on public.%1$s for all to authenticated
      using (public.has_role(institution_id, array['owner','admin','programme_leader']::public.app_role[]))
      with check (public.has_role(institution_id, array['owner','admin','programme_leader']::public.app_role[]))$p$, t);
  end loop;
end $$;

-- Rulesets & templates: global rows readable by all; institution rows by members; QA/admin manage institution rows.
create policy rulesets_select on public.academic_rulesets for select to authenticated
  using (institution_id is null or public.is_member(institution_id));
create policy rulesets_write on public.academic_rulesets for all to authenticated
  using (institution_id is not null and public.has_role(institution_id, array['owner','admin','qa_officer']::public.app_role[]))
  with check (institution_id is not null and public.has_role(institution_id, array['owner','admin','qa_officer']::public.app_role[]));
create policy templates_select on public.templates for select to authenticated
  using (institution_id is null or public.is_member(institution_id));
create policy templates_write on public.templates for all to authenticated
  using (institution_id is not null and public.has_role(institution_id, array['owner','admin','qa_officer']::public.app_role[]))
  with check (institution_id is not null and public.has_role(institution_id, array['owner','admin','qa_officer']::public.app_role[]));

-- Documents: members read; authors (lecturer+) create; author or leaders update; owner/admin delete.
create policy documents_select on public.documents for select to authenticated
  using (public.is_member(institution_id));
create policy documents_insert on public.documents for insert to authenticated
  with check (
    created_by = auth.uid()
    and public.has_role(institution_id, array['owner','admin','qa_officer','programme_leader','lecturer']::public.app_role[])
  );
create policy documents_update on public.documents for update to authenticated
  using (
    (created_by = auth.uid() and public.has_role(institution_id, array['owner','admin','qa_officer','programme_leader','lecturer']::public.app_role[]))
    or public.has_role(institution_id, array['owner','admin','qa_officer','programme_leader']::public.app_role[])
  )
  with check (public.is_member(institution_id));
create policy documents_delete on public.documents for delete to authenticated
  using (public.has_role(institution_id, array['owner','admin']::public.app_role[]));

-- Document versions are append-only.
create policy document_versions_select on public.document_versions for select to authenticated
  using (public.is_member(institution_id));
create policy document_versions_insert on public.document_versions for insert to authenticated
  with check (
    created_by = auth.uid()
    and public.has_role(institution_id, array['owner','admin','qa_officer','programme_leader','lecturer']::public.app_role[])
    and exists (select 1 from public.documents d where d.id = document_id and d.institution_id = document_versions.institution_id)
  );

-- Conversations & messages: private to the owning user within an institution they belong to.
create policy conversations_all on public.conversations for all to authenticated
  using (user_id = auth.uid() and public.is_member(institution_id))
  with check (user_id = auth.uid() and public.is_member(institution_id));
create policy messages_select on public.messages for select to authenticated
  using (exists (select 1 from public.conversations c where c.id = conversation_id and c.user_id = auth.uid()));
create policy messages_insert on public.messages for insert to authenticated
  with check (exists (
    select 1 from public.conversations c
    where c.id = conversation_id and c.user_id = auth.uid() and c.institution_id = messages.institution_id
  ));

-- Knowledge: members read; QA/admin manage.
create policy knowledge_select on public.knowledge_chunks for select to authenticated
  using (public.is_member(institution_id));
create policy knowledge_write on public.knowledge_chunks for all to authenticated
  using (public.has_role(institution_id, array['owner','admin','qa_officer']::public.app_role[]))
  with check (public.has_role(institution_id, array['owner','admin','qa_officer']::public.app_role[]));

-- Jobs: members read their institution's jobs; members create jobs they own.
create policy jobs_select on public.jobs for select to authenticated
  using (public.is_member(institution_id));
create policy jobs_insert on public.jobs for insert to authenticated
  with check (created_by = auth.uid() and public.is_member(institution_id));

-- Audit logs: owner/admin/QA read; members append entries attributed to themselves. No update/delete.
create policy audit_select on public.audit_logs for select to authenticated
  using (public.has_role(institution_id, array['owner','admin','qa_officer']::public.app_role[]));
create policy audit_insert on public.audit_logs for insert to authenticated
  with check (actor_id = auth.uid() and public.is_member(institution_id));

-- ---------------------------------------------------------------------------
-- Storage: private 'documents' bucket; objects stored under '<institution_id>/...'
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('documents', 'documents', false)
on conflict (id) do nothing;

create policy documents_bucket_select on storage.objects for select to authenticated
  using (bucket_id = 'documents' and public.is_member(((storage.foldername(name))[1])::uuid));
create policy documents_bucket_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'documents'
    and public.has_role(((storage.foldername(name))[1])::uuid,
      array['owner','admin','qa_officer','programme_leader','lecturer']::public.app_role[])
  );
