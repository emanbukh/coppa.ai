-- Credit system tables for coursefile.ai pricing redesign
-- 1 credit = 1 coursefile generation (7 documents)

-- Credit balances: one row per institution
create table public.credit_balances (
  institution_id uuid primary key references public.institutions(id) on delete cascade,
  monthly_credits int not null default 0,
  purchased_credits int not null default 0,
  monthly_reset_at timestamptz,
  updated_at timestamptz default now()
);

alter table public.credit_balances enable row level security;

create policy "cb_select" on public.credit_balances
  for select to authenticated
  using (institution_id in (select institution_id from public.memberships where user_id = auth.uid()));

create policy "cb_update" on public.credit_balances
  for update to authenticated
  using (institution_id in (select institution_id from public.memberships where user_id = auth.uid()));

-- Credit transactions: append-only ledger
create table public.credit_transactions (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  type text not null check (type in ('grant_free', 'grant_monthly', 'grant_purchase', 'reserve', 'confirm', 'release')),
  amount int not null,
  credit_source text check (credit_source in ('monthly', 'purchased')),
  generation_event_id uuid references public.generation_events(id),
  payment_id uuid references public.payments(id),
  description text,
  created_at timestamptz default now()
);

create index idx_ct_institution on public.credit_transactions(institution_id);
create index idx_ct_generation on public.credit_transactions(generation_event_id);

alter table public.credit_transactions enable row level security;

create policy "ct_select" on public.credit_transactions
  for select to authenticated
  using (institution_id in (select institution_id from public.memberships where user_id = auth.uid()));

-- Service role needs INSERT on credit_transactions (pipeline runs as service role)
-- No authenticated INSERT policy needed — all inserts go through server-side code with service role client.

-- Credit packs: reference table
create table public.credit_packs (
  id text primary key,
  credits int not null,
  price_myr numeric(10,2) not null,
  active boolean default true
);

insert into public.credit_packs (id, credits, price_myr) values
  ('starter', 5, 15.00),
  ('standard', 15, 35.00),
  ('bulk', 50, 99.00);

alter table public.credit_packs enable row level security;
create policy "cp_select" on public.credit_packs for select to authenticated using (true);
create policy "cp_anon_select" on public.credit_packs for select to anon using (true);

-- Add platform token fields to tenant_config
alter table public.tenant_config
  add column if not exists platform_token_budget int not null default 0,
  add column if not exists platform_tokens_used int not null default 0,
  add column if not exists platform_tokens_reset_at timestamptz,
  add column if not exists openrouter_api_key text;
