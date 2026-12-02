-- WhatsApp integration: contacts, conversations and messages for the
-- Evolution API ↔ JARVIS bridge. These tables are accessed by the background
-- worker via the service-role client only (no browser queries for MVP).

-- ---------------------------------------------------------------------------
-- whatsapp_contacts
-- ---------------------------------------------------------------------------
create table public.whatsapp_contacts (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions (id) on delete cascade,
  phone text not null check (phone ~ '^\d{7,15}$'),
  display_name text,
  user_id uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (institution_id, phone)
);
create index whatsapp_contacts_phone_idx on public.whatsapp_contacts (phone);

alter table public.whatsapp_contacts enable row level security;
-- Service-role only for MVP; no user-facing policies needed yet.
-- Authenticated users with admin+ can view contacts in their institution.
create policy "admin_read_whatsapp_contacts" on public.whatsapp_contacts
  for select to authenticated
  using (public.has_role(institution_id, array['owner','admin','qa_officer']::public.app_role[]));

-- ---------------------------------------------------------------------------
-- whatsapp_conversations
-- ---------------------------------------------------------------------------
create table public.whatsapp_conversations (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions (id) on delete cascade,
  contact_id uuid not null references public.whatsapp_contacts (id) on delete cascade,
  agent_id text not null default 'jarvis'
    check (agent_id in ('jarvis','jebat','kasturi','lekir','bendahara','lekiu','tuah')),
  title text not null default 'WhatsApp conversation',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index whatsapp_conversations_contact_idx
  on public.whatsapp_conversations (contact_id, updated_at desc);

alter table public.whatsapp_conversations enable row level security;
create policy "admin_read_whatsapp_conversations" on public.whatsapp_conversations
  for select to authenticated
  using (public.has_role(institution_id, array['owner','admin','qa_officer']::public.app_role[]));

-- ---------------------------------------------------------------------------
-- whatsapp_messages
-- ---------------------------------------------------------------------------
create table public.whatsapp_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.whatsapp_conversations (id) on delete cascade,
  institution_id uuid not null references public.institutions (id) on delete cascade,
  role public.message_role not null,
  agent_id text,
  content text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index whatsapp_messages_conversation_idx
  on public.whatsapp_messages (conversation_id, created_at);

alter table public.whatsapp_messages enable row level security;
create policy "admin_read_whatsapp_messages" on public.whatsapp_messages
  for select to authenticated
  using (public.has_role(institution_id, array['owner','admin','qa_officer']::public.app_role[]));
