-- Seed credit_balances for existing institutions
-- Free tier: purchased_credits = max(0, 2 - completed_generations)
-- Basic tier: monthly_credits = 2, purchased = 0
-- Pro tier: monthly_credits = 10, purchased = 0

insert into public.credit_balances (institution_id, monthly_credits, purchased_credits)
select
  i.id,
  case
    when tc.tier = 'basic' then 2
    when tc.tier = 'pro' then 10
    else 0
  end,
  case
    when coalesce(tc.tier, 'free') = 'free' then greatest(0, 2 - coalesce(
      (select count(*)::int from public.generation_events ge where ge.institution_id = i.id and ge.status = 'completed'),
      0
    ))
    else 0
  end
from public.institutions i
left join public.tenant_config tc on tc.institution_id = i.id
where not exists (select 1 from public.credit_balances cb where cb.institution_id = i.id);

-- Set platform token budgets based on tier
update public.tenant_config set
  platform_token_budget = case
    when tier = 'basic' then 500000
    when tier = 'pro' then 2000000
    else 0
  end,
  platform_tokens_used = 0
where platform_token_budget = 0;
