-- Phase 2: template workflow (mirrors rulesets), course-linked documents & conversations,
-- seeded structural starter templates.

alter table public.templates add column name text;
alter table public.templates add column source_reference text;
alter table public.templates add column created_by uuid references auth.users (id);
alter table public.templates add column verified_by uuid references auth.users (id);
alter table public.templates add column verified_at timestamptz;
alter table public.templates add column retired_at timestamptz;
update public.templates set name = doc_type || ' ' || version where name is null;
update public.templates set source_reference = 'unspecified' where source_reference is null;
alter table public.templates alter column name set not null;
alter table public.templates alter column source_reference set not null;
alter table public.templates add constraint templates_name_len check (char_length(name) between 2 and 160);
alter table public.templates add constraint templates_source_len check (char_length(source_reference) >= 5);
alter table public.templates add constraint templates_verified_consistent check ((status = 'verified') = (verified_at is not null));

create or replace function public.guard_template_update()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if old.status in ('verified', 'retired') then
    if new.definition is distinct from old.definition
       or new.doc_type is distinct from old.doc_type
       or new.version is distinct from old.version
       or new.name is distinct from old.name
       or new.source_reference is distinct from old.source_reference
       or new.institution_id is distinct from old.institution_id then
      raise exception 'verified or retired templates are immutable; publish a new version' using errcode = 'P0001';
    end if;
    if old.status = 'retired' and new.status <> 'retired' then
      raise exception 'retired templates cannot be reactivated' using errcode = 'P0001';
    end if;
    if old.status = 'verified' and new.status = 'draft_unverified' then
      raise exception 'verified templates cannot return to draft' using errcode = 'P0001';
    end if;
  end if;
  new.created_by := old.created_by;
  if new.status = 'verified' and old.status = 'draft_unverified' then
    new.verified_by := auth.uid();
    new.verified_at := now();
  else
    new.verified_by := old.verified_by;
    new.verified_at := old.verified_at;
  end if;
  if new.status = 'retired' and old.status <> 'retired' then
    new.retired_at := now();
  else
    new.retired_at := old.retired_at;
  end if;
  return new;
end;
$$;
create trigger templates_guard before update on public.templates
  for each row execute function public.guard_template_update();

drop policy templates_write on public.templates;
create policy templates_insert on public.templates for insert to authenticated
  with check (
    institution_id is not null
    and status = 'draft_unverified'
    and verified_by is null
    and created_by = auth.uid()
    and public.has_role(institution_id, array['owner','admin','qa_officer']::public.app_role[])
  );
create policy templates_update on public.templates for update to authenticated
  using (institution_id is not null and public.has_role(institution_id, array['owner','admin','qa_officer']::public.app_role[]))
  with check (institution_id is not null and public.has_role(institution_id, array['owner','admin','qa_officer']::public.app_role[]));
create policy templates_delete on public.templates for delete to authenticated
  using (
    institution_id is not null
    and status = 'draft_unverified'
    and public.has_role(institution_id, array['owner','admin','qa_officer']::public.app_role[])
  );

-- Documents remember the template they were created from (global or own institution).
alter table public.documents add column template_id uuid references public.templates (id) on delete set null;

create or replace function public.check_document_template()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.template_id is not null and not exists (
    select 1 from public.templates t
    where t.id = new.template_id and (t.institution_id is null or t.institution_id = new.institution_id)
  ) then
    raise exception 'template not available to this institution' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger documents_template_check before insert or update of template_id on public.documents
  for each row execute function public.check_document_template();

-- Conversations can carry a course for context (same-tenant enforced by composite FK).
alter table public.conversations add column course_id uuid;
alter table public.conversations add constraint conversations_course_same_tenant
  foreign key (course_id, institution_id) references public.courses (id, institution_id) on delete set null (course_id);

-- Structural starters (global, unverified).
insert into public.templates (institution_id, doc_type, name, version, status, source_reference, definition) values
  (null, 'assessment_plan', 'Assessment plan (starter)', '0.1.0', 'draft_unverified', 'coursefile.ai structural starter — not an official regulator or institutional form. Adapt it to your institution''s official template, cite that source, and have a QA officer verify it.', '{"sections":[{"heading":"Course details","guidance":"Course code, name, credit value and semester."},{"heading":"Assessment plan","guidance":"One row per assessment task. Weights must total the value set in the active ruleset. List the CLOs each task assesses, e.g. CLO1, CLO2.","table":{"purpose":"assessment_plan","columns":[{"key":"assessment","label":"Assessment"},{"key":"weight","label":"Weight (%)"},{"key":"clos","label":"CLOs assessed"},{"key":"timing","label":"Week / timing"}]}},{"heading":"Notes","guidance":"Rubrics, moderation arrangements and any institutional requirements [TO VERIFY]."}]}'::jsonb),
  (null, 'lesson_plan', 'Weekly lesson plan (starter)', '0.1.0', 'draft_unverified', 'coursefile.ai structural starter — not an official regulator or institutional form. Adapt it to your institution''s official template, cite that source, and have a QA officer verify it.', '{"sections":[{"heading":"Course details","guidance":"Course code, name, credit value, delivery mode."},{"heading":"Weekly plan","guidance":"One row per teaching week. Reference the CLOs each week develops.","table":{"purpose":"weekly_plan","columns":[{"key":"week","label":"Week"},{"key":"topic","label":"Topic"},{"key":"clos","label":"CLOs"},{"key":"activities","label":"Teaching & learning activities"},{"key":"assessment","label":"Assessment"}]}}]}'::jsonb),
  (null, 'outcome_analysis', 'CLO analysis (starter)', '0.1.0', 'draft_unverified', 'coursefile.ai structural starter — not an official regulator or institutional form. Adapt it to your institution''s official template, cite that source, and have a QA officer verify it.', '{"sections":[{"heading":"Course details"},{"heading":"Course learning outcomes","guidance":"Each CLO starts with one measurable verb; the level must match the verb.","table":{"purpose":"clo_list","columns":[{"key":"code","label":"Code"},{"key":"statement","label":"Statement"},{"key":"level","label":"Taxonomy level"}]}},{"heading":"Alignment commentary","guidance":"Discuss CLO–PLO alignment and gaps."}]}'::jsonb)
on conflict do nothing;
