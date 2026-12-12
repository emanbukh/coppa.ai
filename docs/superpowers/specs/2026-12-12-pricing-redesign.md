# Pricing Redesign — Credit-Based Model

## Goal

Replace the current tier-based generation limits (2/10/unlimited per month) with a credit-based model where 1 credit = 1 coursefile generation (7 documents). Subscriptions unlock platform features and include monthly credits. Anyone can buy credit packs. AI chat (JARVIS/WhatsApp) uses platform tokens for subscribers, BYOK or OpenRouter for others.

## Architecture

Credits are the currency for coursefile generation. Subscriptions unlock platform features and include monthly credit allocations. Credit packs are one-time purchases available to all users. AI chat access is separate from credits — subscribers get platform tokens, everyone else uses their own API key.

## 1. Tiers & Features

| Feature | Free | Basic (RM 9.90/mo) | Pro (RM 29.90/mo) |
|---|---|---|---|
| **Credits included** | 2 (one-time, lifetime) | +2/month | +10/month |
| **Buy credit packs** | Yes | Yes | Yes |
| **Download PDF** | Yes | Yes | Yes |
| **Download DOCX** | No | Yes | Yes |
| **Edit on platform** | No | Yes | Yes |
| **Google Drive delivery** | No | Yes | Yes |
| **Cross-doc validation** | No | Yes | Yes |
| **Quality retries** | 0 | 3 | 5 |
| **Quality target** | 85% | 90% | 90% |
| **Academic references** | 5 | 10 | 15 |
| **JARVIS chat** | No | Yes (500K tokens/mo) | Yes (2M tokens/mo) |
| **WhatsApp chat** | No | Yes (shared with JARVIS) | Yes (shared with JARVIS) |
| **OpenRouter connect** | No | Yes (when tokens run out) | Yes (when tokens run out) |
| **BYOK (paste API key)** | No | Yes | Yes |

### Key rules

- Free tier gets exactly 2 credits, once, forever. No JARVIS, no BYOK, no OpenRouter.
- Free tier can download generated output as PDF only (direct download, not Google Drive).
- Monthly subscription credits reset on renewal date. Unused monthly credits do NOT roll over.
- Purchased credit pack credits NEVER expire and DO carry over.
- 1 credit = 1 coursefile generation = 7 documents.
- Per-generation cost is NEVER displayed to users anywhere.

## 2. Credit Packs

One-time purchases, available to all tiers (including free). Payment via HitPay (FPX + card).

| Pack | Credits | Price (MYR) | Per Credit |
|---|---|---|---|
| Starter | 5 | RM 15 | RM 3.00 |
| Standard | 15 | RM 35 | RM 2.33 |
| Bulk | 50 | RM 99 | RM 1.98 |

Credits from packs never expire.

## 3. Credit Deduction Flow

Credits are deducted AFTER generation completes, not before. A reservation system prevents double-spending.

### Flow

```
User uploads Table 4
  1. CHECK: credits >= 1? If not → prompt "Buy credits" or "Upgrade", stop.
  2. CHECK: document valid? (PDF/DOCX/XLSX, <10MB) If not → error, stop.
  3. RESERVE: mark 1 credit as "pending" in credit_transactions table.
  4. EXTRACT: run extractCourseContext(). If fails → release reservation, stop. No credit charged.
  5. GENERATE: run pipeline (7 documents).
  6. EVALUATE:
     - If 4+ documents generated successfully → CONFIRM reservation (deduct credit).
     - If <4 documents generated → RELEASE reservation (return credit).
  7. NOTIFY user of result and remaining balance.
```

### Deduction rules

| Outcome | Credit charged? | User message |
|---|---|---|
| 7/7 docs generated | Yes | "Generation complete! 1 credit used." |
| 4-6/7 docs generated | Yes | "Generation complete (X/7 docs). 1 credit used." |
| 1-3/7 docs generated | No | "Generation mostly failed. Credit returned." |
| 0/7 total failure | No | "Generation failed. Credit returned. Try again." |
| LLM API error | No | "Service error. Credit returned." |
| Invalid document (can't extract) | No | "Could not read your Table 4. No credit used." |
| 0 credits available | Blocked | "No credits. Buy credits or upgrade." |

### Credit deduction order

When confirming a deduction:
1. Use **monthly subscription credits** first (use-it-or-lose-it, reset on renewal).
2. Then use **purchased credits** (never expire, FIFO by purchase date).

### What the user sees

**Dashboard:**
```
Credits: 7 remaining
  2 monthly (resets 15 Jan)
  5 purchased
```

**Before generation (WhatsApp):**
```
Generating 7 coursefiles. This uses 1 credit. You have 7 remaining.
```

**After success:**
```
Generation complete! 1 credit used. 6 credits remaining.
```

**At zero credits:**
```
No credits remaining.
[Buy Credits]  [Upgrade Plan]
```

## 4. AI Access (JARVIS & WhatsApp Chat)

Separate from generation credits. Chat uses tokens, not credits.

### Three AI sources (priority order)

1. **Platform tokens** — included for Basic/Pro subscribers. Uses Ariaseta/DeepSeek v4.1 Flash. Limited monthly allocation. Free for the user.
2. **BYOK** — user pastes their own API key (OpenRouter, Anthropic, etc.). Unlimited, their cost. Available to Basic/Pro only.
3. **OpenRouter auto-provision** — OAuth PKCE flow. User creates/connects OpenRouter account, tops up credits there. Zero markup from coursefile.ai. Available to Basic/Pro only.

### Token allocations

| Tier | Platform tokens/month | Fallback |
|---|---|---|
| Free | None | No chat access |
| Basic | 500,000 | BYOK or OpenRouter |
| Pro | 2,000,000 | BYOK or OpenRouter |

Monthly platform tokens reset on subscription renewal. Do not roll over.

### Model selection

| Context | Model | User can change? |
|---|---|---|
| Coursefile generation (credits) | DeepSeek v4.1 Flash | No — locked |
| JARVIS chat (platform tokens) | DeepSeek v4.1 Flash | No — locked |
| JARVIS chat (user's own key) | DeepSeek v4.1 Flash default | Yes — user picks |
| WhatsApp (platform tokens) | DeepSeek v4.1 Flash | No — locked |

### OpenRouter connect flow

1. User clicks "Connect OpenRouter" in Settings → AI.
2. OAuth PKCE redirect → user creates/logs into OpenRouter account.
3. API key returned and stored encrypted in tenant_config.
4. User tops up credits at OpenRouter directly (link: `https://openrouter.ai/settings/credits`).
5. Zero markup — OpenRouter charges at their rates.
6. Free OpenRouter models available even without top-up (rate-limited by OpenRouter).

### When platform tokens run out

Chat shows: "Monthly AI tokens used. Connect your own API key to continue chatting."
Options: "Connect OpenRouter" button or "Add API key" (BYOK).

## 5. Payment & Billing

### Payment provider
HitPay. Currency: MYR. Methods: FPX (online banking) + credit/debit card.

### Three payment types

**Subscriptions (recurring):**
- Basic: RM 9.90/month. Pro: RM 29.90/month.
- Auto-renew via card tokenization (opt-in).
- Manual renewal via FPX or card.
- 30-day periods. Downgrade to free on expiry if not renewed.

**Credit packs (one-time):**
- Starter (5 credits, RM 15), Standard (15, RM 35), Bulk (50, RM 99).
- Instant credit addition after payment confirmed via webhook.
- Available to all tiers including free.

**WhatsApp purchase flow:**
- User types "buy credits" or "upgrade" → bot sends HitPay payment link.
- After payment webhook confirms → credits added.
- Bot replies: "5 credits added! You now have 7 credits."

### Invoices
- Auto-generated for every payment (subscriptions + credit packs).
- Sequential numbering: INV-2026-0001.
- Available in Settings → Subscription → Payment History.

## 6. Data Model Changes

### New table: `credit_balances`

```sql
create table public.credit_balances (
  institution_id uuid primary key references institutions(id) on delete cascade,
  monthly_credits int not null default 0,
  purchased_credits int not null default 0,
  monthly_reset_at timestamptz,
  updated_at timestamptz default now()
);
```

### New table: `credit_transactions`

```sql
create table public.credit_transactions (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references institutions(id) on delete cascade,
  type text not null check (type in ('grant_free', 'grant_monthly', 'grant_purchase', 'reserve', 'confirm', 'release')),
  amount int not null, -- positive for grants, negative for deductions
  credit_source text check (credit_source in ('monthly', 'purchased')),
  generation_event_id uuid references generation_events(id),
  payment_id uuid references payments(id),
  description text,
  created_at timestamptz default now()
);
```

### New table: `credit_packs`

```sql
create table public.credit_packs (
  id text primary key, -- 'starter', 'standard', 'bulk'
  credits int not null,
  price_myr numeric(10,2) not null,
  active boolean default true
);

insert into credit_packs values
  ('starter', 5, 15.00, true),
  ('standard', 15, 35.00, true),
  ('bulk', 50, 99.00, true);
```

### Modify `tenant_config`

Add columns:
- `platform_token_budget int default 0` — monthly platform token allocation (0 for free, 500000 for basic, 2000000 for pro)
- `platform_tokens_used int default 0` — tokens consumed this month
- `platform_tokens_reset_at timestamptz` — when to reset usage counter
- `openrouter_api_key text` — encrypted, from OAuth PKCE flow

### Modify `TIER_LIMITS`

Replace `maxGenerations` with credit-based fields:

```typescript
export const TIER_LIMITS: Record<Tier, {
  monthlyCredits: number;      // credits granted on renewal (0 for free)
  freeCredits: number;         // one-time credits on account creation (2 for free, 0 for paid)
  maxRetries: number;
  qualityTarget: number;
  maxRefs: number;
  platformTokens: number;     // monthly AI chat tokens (0 for free)
  canDownloadDocx: boolean;
  canEdit: boolean;
  canDrive: boolean;
  canChat: boolean;
  canCrossValidate: boolean;
}> = {
  free:  { monthlyCredits: 0,  freeCredits: 2, maxRetries: 0, qualityTarget: 85, maxRefs: 5,  platformTokens: 0,       canDownloadDocx: false, canEdit: false, canDrive: false, canChat: false, canCrossValidate: false },
  basic: { monthlyCredits: 2,  freeCredits: 0, maxRetries: 3, qualityTarget: 90, maxRefs: 10, platformTokens: 500000,  canDownloadDocx: true,  canEdit: true,  canDrive: true,  canChat: true,  canCrossValidate: true },
  pro:   { monthlyCredits: 10, freeCredits: 0, maxRetries: 5, qualityTarget: 90, maxRefs: 15, platformTokens: 2000000, canDownloadDocx: true,  canEdit: true,  canDrive: true,  canChat: true,  canCrossValidate: true },
};
```

## 7. Files to Create/Modify

### New files
- `src/lib/credits/balance.ts` — getCreditBalance, reserveCredit, confirmCredit, releaseCredit, grantCredits
- `src/lib/credits/packs.ts` — listPacks, purchasePack (creates HitPay payment)
- `src/app/api/credits/purchase/route.ts` — POST endpoint for buying credit packs
- `src/app/api/credits/balance/route.ts` — GET endpoint for current balance
- `supabase/migrations/YYYYMMDD_credit_system.sql` — new tables + RLS policies

### Modified files
- `src/lib/tenant/types.ts` — update TIER_LIMITS to credit-based
- `src/lib/coursefile/pipeline.ts` — add credit reservation/confirmation/release around generation
- `src/lib/whatsapp/handler.ts` — update credit check, add "buy credits" WhatsApp flow
- `src/app/workspace/page.tsx` — show credit balance instead of generation count
- `src/app/workspace/settings/subscription/page.tsx` — add credit pack purchase UI
- `src/app/pricing/page.tsx` — update with credit packs, new feature matrix
- `src/app/workspace/upload/page.tsx` — credit check before upload
- `src/app/api/subscription/webhook/route.ts` — grant monthly credits on subscription renewal
- `src/app/api/coursefiles/download/route.ts` — check canDownloadDocx from TIER_LIMITS
- `src/app/api/coursefiles/edit/route.ts` — check canEdit from TIER_LIMITS
- `src/components/chat/jarvis-fab.tsx` — hide for free tier (canChat check)
- `src/lib/ai/config.server.ts` — platform token budget tracking

## 8. Migration Path

Existing users:
- All existing institutions get their current tier preserved.
- Free tier users who have used <2 generations: set purchased_credits = 2 - generations_used.
- Free tier users who have used >=2: set purchased_credits = 0 (they already used their free credits).
- Basic/Pro users: grant monthly credits based on their tier, set monthly_reset_at to current period end.

## 9. Costs & Margins

| Item | Platform cost | User pays | Margin |
|---|---|---|---|
| 1 generation (7 docs) | ~RM 0.13 | 1 credit (~RM 1.98-3.00) | 93-96% |
| Basic subscription | ~RM 0.26/mo (2 generations) | RM 9.90/mo | 97% |
| Pro subscription | ~RM 1.30/mo (10 generations) | RM 29.90/mo | 96% |
| JARVIS chat (500K tokens) | ~RM 0.35/mo | Included in Basic | — |
| JARVIS chat (2M tokens) | ~RM 1.40/mo | Included in Pro | — |

Total platform cost per Pro user (10 gens + 2M chat tokens): ~RM 2.70/mo. Revenue: RM 29.90. Margin: 91%.

## 10. What is NOT in scope

- Annual pricing / discounts — not needed at launch.
- Enterprise / institutional tier — comes later when there's traction.
- Usage analytics dashboard — build when there are enough users.
- Referral / affiliate system — later.
- Promo codes / coupons — later.
- PDF download for free tier uses LibreOffice conversion on-server — no external cost.
