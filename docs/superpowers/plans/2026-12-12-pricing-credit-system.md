# Pricing Redesign — Credit System Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace monthly generation limits with a credit-based system: 1 credit = 1 generation (7 docs). Subscriptions unlock platform features + monthly credits. Anyone can buy credit packs.

**Architecture:** New `credit_balances` and `credit_transactions` tables track credits. `TIER_LIMITS` gains feature-gate booleans. Pipeline uses reserve/confirm/release pattern. AI chat access controlled by platform token budget in tenant_config.

**Tech Stack:** Supabase (Postgres), TypeScript, Zod, HitPay, Next.js App Router, Vitest

**Spec:** `docs/superpowers/specs/2026-12-12-pricing-redesign.md`

---

### Task 1: Database Migration — Credit Tables

**Files:**
- Create: `supabase/migrations/20261212010000_credit_system.sql`

- [ ] **Step 1: Write the migration**

```sql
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
  credit_source text check (credit_source in ('monthly', 'purchased', null)),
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
```

- [ ] **Step 2: Run the migration**

```bash
pnpm db:reset
# Or on production: apply via Supabase dashboard SQL editor
```

- [ ] **Step 3: Regenerate types**

```bash
pnpm db:types
```

- [ ] **Step 4: Commit**

```bash
git add supabase/migrations/20261212010000_credit_system.sql src/lib/supabase/database.types.ts
git commit -m "feat: add credit_balances, credit_transactions, credit_packs tables"
```

---

### Task 2: Update TIER_LIMITS and Types

**Files:**
- Modify: `src/lib/tenant/types.ts`
- Test: `tests/unit/tenant-types.test.ts`

- [ ] **Step 1: Write the failing test**

```typescript
// tests/unit/tenant-types.test.ts
import { describe, it, expect } from "vitest";
import { TIER_LIMITS } from "@/lib/tenant/types";

describe("TIER_LIMITS", () => {
  it("free tier has 2 free credits and no monthly credits", () => {
    expect(TIER_LIMITS.free.freeCredits).toBe(2);
    expect(TIER_LIMITS.free.monthlyCredits).toBe(0);
  });

  it("basic tier has 2 monthly credits and platform tokens", () => {
    expect(TIER_LIMITS.basic.monthlyCredits).toBe(2);
    expect(TIER_LIMITS.basic.platformTokens).toBe(500_000);
    expect(TIER_LIMITS.basic.canChat).toBe(true);
  });

  it("pro tier has 10 monthly credits and 2M platform tokens", () => {
    expect(TIER_LIMITS.pro.monthlyCredits).toBe(10);
    expect(TIER_LIMITS.pro.platformTokens).toBe(2_000_000);
  });

  it("free tier cannot download DOCX, edit, use Drive, or chat", () => {
    expect(TIER_LIMITS.free.canDownloadDocx).toBe(false);
    expect(TIER_LIMITS.free.canEdit).toBe(false);
    expect(TIER_LIMITS.free.canDrive).toBe(false);
    expect(TIER_LIMITS.free.canChat).toBe(false);
  });

  it("basic and pro can download DOCX, edit, use Drive, and chat", () => {
    for (const tier of ["basic", "pro"] as const) {
      expect(TIER_LIMITS[tier].canDownloadDocx).toBe(true);
      expect(TIER_LIMITS[tier].canEdit).toBe(true);
      expect(TIER_LIMITS[tier].canDrive).toBe(true);
      expect(TIER_LIMITS[tier].canChat).toBe(true);
    }
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
pnpm vitest run tests/unit/tenant-types.test.ts
```
Expected: FAIL — `freeCredits` property does not exist.

- [ ] **Step 3: Update TIER_LIMITS**

Replace the existing `TIER_LIMITS` in `src/lib/tenant/types.ts`:

```typescript
export interface TierLimits {
  monthlyCredits: number;
  freeCredits: number;
  maxRetries: number;
  qualityTarget: number;
  maxRefs: number;
  platformTokens: number;
  canDownloadDocx: boolean;
  canEdit: boolean;
  canDrive: boolean;
  canChat: boolean;
  canCrossValidate: boolean;
}

export const TIER_LIMITS: Record<Tier, TierLimits> = {
  free:  { monthlyCredits: 0,  freeCredits: 2, maxRetries: 0, qualityTarget: 85, maxRefs: 5,  platformTokens: 0,       canDownloadDocx: false, canEdit: false, canDrive: false, canChat: false, canCrossValidate: false },
  basic: { monthlyCredits: 2,  freeCredits: 0, maxRetries: 3, qualityTarget: 90, maxRefs: 10, platformTokens: 500_000, canDownloadDocx: true,  canEdit: true,  canDrive: true,  canChat: true,  canCrossValidate: true },
  pro:   { monthlyCredits: 10, freeCredits: 0, maxRetries: 5, qualityTarget: 90, maxRefs: 15, platformTokens: 2_000_000, canDownloadDocx: true,  canEdit: true,  canDrive: true,  canChat: true,  canCrossValidate: true },
};
```

- [ ] **Step 4: Run test to verify it passes**

```bash
pnpm vitest run tests/unit/tenant-types.test.ts
```
Expected: PASS

- [ ] **Step 5: Fix all references to old TIER_LIMITS shape**

Search for `maxGenerations` and replace with credit-based checks. Files that reference `TIER_LIMITS`:
- `src/app/api/generate/route.ts` — replace `maxGenerations` check with credit balance check
- `src/app/workspace/upload/page.tsx` — replace monthly count with credit balance display
- `src/app/workspace/page.tsx` — replace usage meter
- `src/app/workspace/settings/subscription/page.tsx` — update feature list
- `src/lib/coursefile/pipeline.ts` — uses `tierLimits.maxRetries` (unchanged, still works)
- `src/lib/whatsapp/handler.ts` — replace generation limit check with credit check

For now, update only the type references so the build passes. UI updates are in later tasks.

```bash
# Find all references
grep -rn "maxGenerations" src/
```

Replace each `limits.maxGenerations` check with a temporary `// TODO: replace with credit check` comment AND keep the code compiling by accessing valid properties.

- [ ] **Step 6: Run typecheck**

```bash
pnpm typecheck
```
Expected: PASS (no type errors)

- [ ] **Step 7: Commit**

```bash
git add src/lib/tenant/types.ts tests/unit/tenant-types.test.ts
git commit -m "feat: redesign TIER_LIMITS with credits and feature gates"
```

---

### Task 3: Credit Balance Module

**Files:**
- Create: `src/lib/credits/balance.ts`
- Test: `tests/unit/credits-balance.test.ts`

- [ ] **Step 1: Write the failing test**

```typescript
// tests/unit/credits-balance.test.ts
import { describe, it, expect } from "vitest";
import { totalCredits, deductionSource } from "@/lib/credits/balance";

describe("totalCredits", () => {
  it("sums monthly and purchased credits", () => {
    expect(totalCredits({ monthly_credits: 2, purchased_credits: 5 })).toBe(7);
  });

  it("returns 0 when both are 0", () => {
    expect(totalCredits({ monthly_credits: 0, purchased_credits: 0 })).toBe(0);
  });
});

describe("deductionSource", () => {
  it("deducts from monthly first", () => {
    expect(deductionSource({ monthly_credits: 2, purchased_credits: 5 })).toBe("monthly");
  });

  it("falls back to purchased when monthly is 0", () => {
    expect(deductionSource({ monthly_credits: 0, purchased_credits: 5 })).toBe("purchased");
  });

  it("returns null when both are 0", () => {
    expect(deductionSource({ monthly_credits: 0, purchased_credits: 0 })).toBeNull();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
pnpm vitest run tests/unit/credits-balance.test.ts
```
Expected: FAIL — module not found.

- [ ] **Step 3: Implement credit balance module**

```typescript
// src/lib/credits/balance.ts
import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { log } from "@/lib/log";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyClient = SupabaseClient<any, any, any>;

export interface CreditBalance {
  monthly_credits: number;
  purchased_credits: number;
  monthly_reset_at: string | null;
}

export function totalCredits(b: Pick<CreditBalance, "monthly_credits" | "purchased_credits">): number {
  return b.monthly_credits + b.purchased_credits;
}

export function deductionSource(b: Pick<CreditBalance, "monthly_credits" | "purchased_credits">): "monthly" | "purchased" | null {
  if (b.monthly_credits > 0) return "monthly";
  if (b.purchased_credits > 0) return "purchased";
  return null;
}

/** Get or create a credit balance for an institution. */
export async function getCreditBalance(supabase: AnyClient, institutionId: string): Promise<CreditBalance> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;
  const { data } = await db
    .from("credit_balances")
    .select("monthly_credits, purchased_credits, monthly_reset_at")
    .eq("institution_id", institutionId)
    .maybeSingle();

  if (data) return data as CreditBalance;

  // Auto-create with free tier credits
  const { TIER_LIMITS } = await import("@/lib/tenant/types");
  const { data: tc } = await db.from("tenant_config").select("tier").eq("institution_id", institutionId).maybeSingle();
  const tier = (tc?.tier as string) ?? "free";
  const freeCredits = TIER_LIMITS[tier as keyof typeof TIER_LIMITS]?.freeCredits ?? 2;

  await db.from("credit_balances").insert({
    institution_id: institutionId,
    monthly_credits: 0,
    purchased_credits: freeCredits,
  });

  // Log the grant
  if (freeCredits > 0) {
    await db.from("credit_transactions").insert({
      institution_id: institutionId,
      type: "grant_free",
      amount: freeCredits,
      credit_source: "purchased",
      description: `Free trial: ${freeCredits} credits`,
    });
  }

  return { monthly_credits: 0, purchased_credits: freeCredits, monthly_reset_at: null };
}

/** Reserve 1 credit before generation. Returns the transaction ID or null if insufficient. */
export async function reserveCredit(
  supabase: AnyClient,
  institutionId: string,
  generationEventId: string,
): Promise<{ transactionId: string; source: "monthly" | "purchased" } | null> {
  const balance = await getCreditBalance(supabase, institutionId);
  const source = deductionSource(balance);
  if (!source) return null;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;

  // Deduct from balance
  const field = source === "monthly" ? "monthly_credits" : "purchased_credits";
  const { error: upErr } = await db
    .from("credit_balances")
    .update({ [field]: balance[field] - 1, updated_at: new Date().toISOString() })
    .eq("institution_id", institutionId)
    .gte(field, 1); // optimistic concurrency: only update if still >= 1

  if (upErr) {
    log.error("credits.reserve_failed", { institutionId, error: upErr.message });
    return null;
  }

  // Record transaction
  const { data: tx } = await db
    .from("credit_transactions")
    .insert({
      institution_id: institutionId,
      type: "reserve",
      amount: -1,
      credit_source: source,
      generation_event_id: generationEventId,
      description: "Credit reserved for generation",
    })
    .select("id")
    .single();

  return tx ? { transactionId: (tx as { id: string }).id, source } : null;
}

/** Confirm a reserved credit (generation succeeded with 4+ docs). */
export async function confirmCredit(
  supabase: AnyClient,
  institutionId: string,
  generationEventId: string,
): Promise<void> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await (supabase as any).from("credit_transactions").insert({
    institution_id: institutionId,
    type: "confirm",
    amount: 0,
    generation_event_id: generationEventId,
    description: "Credit confirmed — generation successful",
  });
}

/** Release a reserved credit back (generation failed with <4 docs). */
export async function releaseCredit(
  supabase: AnyClient,
  institutionId: string,
  generationEventId: string,
  source: "monthly" | "purchased",
): Promise<void> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;
  const field = source === "monthly" ? "monthly_credits" : "purchased_credits";

  await db
    .from("credit_balances")
    .update({ [field]: db.rpc ? undefined : undefined }) // need raw SQL increment
    .eq("institution_id", institutionId);

  // Use direct increment via RPC or manual read-update
  const { data: current } = await db
    .from("credit_balances")
    .select(field)
    .eq("institution_id", institutionId)
    .single();

  if (current) {
    await db
      .from("credit_balances")
      .update({ [field]: (current as Record<string, number>)[field] + 1, updated_at: new Date().toISOString() })
      .eq("institution_id", institutionId);
  }

  await db.from("credit_transactions").insert({
    institution_id: institutionId,
    type: "release",
    amount: 1,
    credit_source: source,
    generation_event_id: generationEventId,
    description: "Credit returned — generation failed",
  });

  log.info("credits.released", { institutionId, source });
}

/** Grant monthly credits on subscription renewal. Resets monthly balance. */
export async function grantMonthlyCredits(
  supabase: AnyClient,
  institutionId: string,
  credits: number,
): Promise<void> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;
  const resetAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();

  await db
    .from("credit_balances")
    .upsert({
      institution_id: institutionId,
      monthly_credits: credits,
      monthly_reset_at: resetAt,
      updated_at: new Date().toISOString(),
    }, { onConflict: "institution_id" });

  await db.from("credit_transactions").insert({
    institution_id: institutionId,
    type: "grant_monthly",
    amount: credits,
    credit_source: "monthly",
    description: `Monthly grant: ${credits} credits`,
  });
}

/** Grant purchased credits after payment. */
export async function grantPurchasedCredits(
  supabase: AnyClient,
  institutionId: string,
  credits: number,
  paymentId: string,
): Promise<void> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;
  const { data: current } = await db
    .from("credit_balances")
    .select("purchased_credits")
    .eq("institution_id", institutionId)
    .single();

  const currentPurchased = (current as { purchased_credits: number } | null)?.purchased_credits ?? 0;

  await db
    .from("credit_balances")
    .upsert({
      institution_id: institutionId,
      purchased_credits: currentPurchased + credits,
      updated_at: new Date().toISOString(),
    }, { onConflict: "institution_id" });

  await db.from("credit_transactions").insert({
    institution_id: institutionId,
    type: "grant_purchase",
    amount: credits,
    credit_source: "purchased",
    payment_id: paymentId,
    description: `Purchased ${credits} credits`,
  });

  log.info("credits.purchased", { institutionId, credits, paymentId });
}
```

- [ ] **Step 4: Run tests**

```bash
pnpm vitest run tests/unit/credits-balance.test.ts
```
Expected: PASS (pure function tests pass; DB functions are integration-tested later)

- [ ] **Step 5: Commit**

```bash
git add src/lib/credits/balance.ts tests/unit/credits-balance.test.ts
git commit -m "feat: credit balance module — reserve/confirm/release/grant"
```

---

### Task 4: Credit Packs Module

**Files:**
- Create: `src/lib/credits/packs.ts`

- [ ] **Step 1: Implement credit packs module**

```typescript
// src/lib/credits/packs.ts
import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { createPaymentRequest } from "@/lib/payment/hitpay";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyClient = SupabaseClient<any, any, any>;

export interface CreditPack {
  id: string;
  credits: number;
  priceMyr: number;
}

export async function listPacks(supabase: AnyClient): Promise<CreditPack[]> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data } = await (supabase as any)
    .from("credit_packs")
    .select("id, credits, price_myr")
    .eq("active", true)
    .order("credits", { ascending: true });

  return (data ?? []).map((p: Record<string, unknown>) => ({
    id: p.id as string,
    credits: p.credits as number,
    priceMyr: Number(p.price_myr),
  }));
}

export async function purchasePack(
  institutionId: string,
  packId: string,
  packs: CreditPack[],
  channel: "web" | "whatsapp",
  redirectUrl: string,
): Promise<{ paymentUrl: string }> {
  const pack = packs.find((p) => p.id === packId);
  if (!pack) throw new Error(`Unknown credit pack: ${packId}`);

  const reference = `${institutionId}:credits:${packId}:${channel}:${Date.now()}`;

  const result = await createPaymentRequest({
    amount: pack.priceMyr.toFixed(2),
    currency: "MYR",
    name: `${pack.credits} Credit Pack`,
    reference,
    redirectUrl,
    webhookUrl: `${process.env.NEXT_PUBLIC_APP_URL}/api/credits/webhook`,
  });

  return { paymentUrl: result.url };
}
```

- [ ] **Step 2: Commit**

```bash
git add src/lib/credits/packs.ts
git commit -m "feat: credit packs module — list packs and purchase via HitPay"
```

---

### Task 5: Credit Purchase API + Webhook

**Files:**
- Create: `src/app/api/credits/purchase/route.ts`
- Create: `src/app/api/credits/webhook/route.ts`
- Create: `src/app/api/credits/balance/route.ts`

- [ ] **Step 1: Create purchase endpoint**

```typescript
// src/app/api/credits/purchase/route.ts
import "server-only";
import { getCurrentUser, getActiveMembership } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { jsonError } from "@/lib/http/errors";
import { listPacks, purchasePack } from "@/lib/credits/packs";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return jsonError(401, "unauthenticated", "Sign in required.");

  const membership = await getActiveMembership();
  if (!membership) return jsonError(403, "no_institution", "No active institution.");

  const body = await request.json().catch(() => null);
  const packId = (body as Record<string, unknown> | null)?.packId;
  if (typeof packId !== "string") return jsonError(400, "invalid_pack", "Pack ID required.");

  const supabase = await createClient();
  const packs = await listPacks(supabase);

  try {
    const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "https://coursefile.ai";
    const result = await purchasePack(
      membership.institutionId,
      packId,
      packs,
      "web",
      `${appUrl}/workspace/settings/subscription?credit_success=1`,
    );
    return NextResponse.json({ url: result.paymentUrl });
  } catch (err) {
    return jsonError(400, "purchase_failed", err instanceof Error ? err.message : "Purchase failed.");
  }
}
```

- [ ] **Step 2: Create webhook endpoint**

```typescript
// src/app/api/credits/webhook/route.ts
import "server-only";
import { createClient } from "@supabase/supabase-js";
import { serverEnv } from "@/lib/env";
import { jsonError } from "@/lib/http/errors";
import { verifyWebhook } from "@/lib/payment/hitpay";
import { grantPurchasedCredits } from "@/lib/credits/balance";
import { createPaymentRecord } from "@/lib/payment/payments";
import { log } from "@/lib/log";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const env = serverEnv();
  const body = await request.formData().catch(() => null);
  if (!body) return jsonError(400, "invalid_body", "Invalid form data.");

  const data = Object.fromEntries(body.entries()) as Record<string, string>;

  if (!verifyWebhook(data)) {
    return jsonError(401, "invalid_signature", "Webhook signature failed.");
  }

  if (data.status !== "completed") {
    return new Response(null, { status: 200 });
  }

  const reference = data.reference_number ?? "";
  const parts = reference.split(":");
  // Format: {institutionId}:credits:{packId}:{channel}:{timestamp}
  if (parts[1] !== "credits" || parts.length < 5) {
    return new Response(null, { status: 200 }); // Not a credit purchase
  }

  const institutionId = parts[0]!;
  const packId = parts[2]!;

  const supabase = createClient(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.SUPABASE_SECRET_KEY ?? env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    { auth: { persistSession: false } },
  );

  // Look up pack credits
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: pack } = await (supabase as any)
    .from("credit_packs")
    .select("credits")
    .eq("id", packId)
    .single();

  if (!pack) {
    log.error("credits.webhook_unknown_pack", { packId, reference });
    return new Response(null, { status: 200 });
  }

  // Record payment
  const paymentRecord = await createPaymentRecord(supabase, {
    institutionId,
    hitpayPaymentId: data.payment_id ?? `credit-${Date.now()}`,
    amount: parseFloat(data.amount ?? "0"),
    currency: "MYR",
    status: "completed",
    paymentMethod: data.payment_type ?? "unknown",
    referenceNumber: reference,
  });

  // Grant credits
  await grantPurchasedCredits(
    supabase,
    institutionId,
    (pack as { credits: number }).credits,
    paymentRecord.id,
  );

  log.info("credits.webhook_granted", { institutionId, packId, credits: (pack as { credits: number }).credits });
  return new Response(null, { status: 200 });
}
```

- [ ] **Step 3: Create balance endpoint**

```typescript
// src/app/api/credits/balance/route.ts
import "server-only";
import { NextResponse } from "next/server";
import { getCurrentUser, getActiveMembership } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { jsonError } from "@/lib/http/errors";
import { getCreditBalance, totalCredits } from "@/lib/credits/balance";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return jsonError(401, "unauthenticated", "Sign in required.");

  const membership = await getActiveMembership();
  if (!membership) return jsonError(403, "no_institution", "No active institution.");

  const supabase = await createClient();
  const balance = await getCreditBalance(supabase, membership.institutionId);

  return NextResponse.json({
    monthly: balance.monthly_credits,
    purchased: balance.purchased_credits,
    total: totalCredits(balance),
    monthlyResetAt: balance.monthly_reset_at,
  });
}
```

- [ ] **Step 4: Commit**

```bash
git add src/app/api/credits/
git commit -m "feat: credit purchase API, webhook, and balance endpoint"
```

---

### Task 6: Pipeline Credit Integration

**Files:**
- Modify: `src/lib/coursefile/pipeline.ts`
- Modify: `src/lib/whatsapp/handler.ts`

- [ ] **Step 1: Add credit reservation to PipelineInput**

In `src/lib/coursefile/pipeline.ts`, add to `PipelineInput`:

```typescript
export interface PipelineInput {
  documentText: string;
  tenantConfig: TenantConfig;
  userId: string;
  channel: "whatsapp" | "web";
  supabase: SupabaseClient;
  onProgress?: (message: string) => Promise<void>;
  /** Credit reservation info — pipeline confirms or releases after generation. */
  creditReservation?: {
    transactionId: string;
    source: "monthly" | "purchased";
    institutionId: string;
  } | null;
}
```

Add to `PipelineResult`:

```typescript
export interface PipelineResult {
  // ... existing fields ...
  /** Number of documents that generated successfully (score > 0). */
  successfulDocs: number;
}
```

- [ ] **Step 2: Add credit confirm/release after generation loop**

After the generation loop (after cross-doc validation, before DOCX building), add:

```typescript
// Count successful documents
const successfulDocs = results.filter(r => r.score > 0).length;

// Credit confirmation/release
if (input.creditReservation) {
  const { confirmCredit, releaseCredit } = await import("@/lib/credits/balance");
  if (successfulDocs >= 4) {
    await confirmCredit(supabase, input.creditReservation.institutionId, eventId);
  } else {
    await releaseCredit(supabase, input.creditReservation.institutionId, eventId, input.creditReservation.source);
    await progress("Generation mostly failed. Your credit has been returned.");
  }
}
```

Include `successfulDocs` in the return object.

- [ ] **Step 3: Update WhatsApp handler to use credits**

In `src/lib/whatsapp/handler.ts`, replace the `getMonthlyGenerationCount` / `maxGenerations` check block (around lines 318-348) with:

```typescript
// 2. Check credits
const { getCreditBalance, totalCredits: totalCred, reserveCredit } = await import("@/lib/credits/balance");
const balance = await getCreditBalance(supabase, institutionId);
if (totalCred(balance) < 1) {
  await sendText(config, replyTo,
    `No credits remaining.\n\n` +
    `Buy credits: ${input.appUrl}/workspace/settings/subscription\n` +
    `Or reply "buy credits" for a payment link.`);
  return;
}
```

Before calling `runPipeline`, reserve the credit:

```typescript
const reservation = await reserveCredit(supabase, institutionId, eventId_placeholder);
// Note: eventId is created inside pipeline. Pass reservation to pipeline.
```

Actually, the reservation needs the `generationEventId` which is created inside the pipeline. Adjust: reserve credit BEFORE pipeline, using a temporary reference, then the pipeline's confirm/release uses the actual eventId.

Better approach: pass the reservation into the pipeline and let the pipeline handle confirm/release (already designed in Step 2).

```typescript
// Reserve credit before pipeline
const reservation = await reserveCredit(supabase, institutionId, "pending");
if (!reservation) {
  await sendText(config, replyTo, "No credits remaining. Buy credits or upgrade your plan.");
  return;
}

const result = await runPipeline({
  // ... existing fields ...
  creditReservation: {
    transactionId: reservation.transactionId,
    source: reservation.source,
    institutionId,
  },
});
```

- [ ] **Step 4: Commit**

```bash
git add src/lib/coursefile/pipeline.ts src/lib/whatsapp/handler.ts
git commit -m "feat: integrate credit reserve/confirm/release into pipeline"
```

---

### Task 7: Update Upload Page and Generate API

**Files:**
- Modify: `src/app/workspace/upload/page.tsx`
- Modify: `src/app/api/generate/route.ts`

- [ ] **Step 1: Update upload page credit display**

Replace the `monthlyCount` / `maxGenerations` logic with credit balance:

```typescript
import { getCreditBalance, totalCredits } from "@/lib/credits/balance";

// Replace:
// const monthlyCount = await getMonthlyGenerationCount(supabase, membership.institutionId);
// const limits = TIER_LIMITS[config.tier];
// const remaining = isUnlimited ? null : limits.maxGenerations - monthlyCount;
// const overLimit = !isUnlimited && monthlyCount >= limits.maxGenerations;

// With:
const balance = await getCreditBalance(supabase, membership.institutionId);
const remaining = totalCredits(balance);
const overLimit = remaining < 1;
```

Update the UI text:
- "No credits remaining" instead of "Monthly generation limit reached"
- Show `{remaining} credits remaining` instead of monthly count
- Link to buy credits page

- [ ] **Step 2: Update generate API credit check**

In `src/app/api/generate/route.ts`, replace the `maxGenerations` check with:

```typescript
import { getCreditBalance, totalCredits, reserveCredit } from "@/lib/credits/balance";

const balance = await getCreditBalance(supabase, membership.institutionId);
if (totalCredits(balance) < 1) {
  return jsonError(402, "no_credits", "No credits remaining. Buy credits or upgrade your plan.");
}
```

- [ ] **Step 3: Commit**

```bash
git add src/app/workspace/upload/page.tsx src/app/api/generate/route.ts
git commit -m "feat: upload page and generate API use credit balance"
```

---

### Task 8: Update Dashboard Credit Display

**Files:**
- Modify: `src/app/workspace/page.tsx`

- [ ] **Step 1: Replace monthly usage with credit balance**

In the dashboard, replace `getMonthlyGenerationCount` with credit balance:

```typescript
import { getCreditBalance, totalCredits } from "@/lib/credits/balance";

// Replace:
// const monthlyCount = await getMonthlyGenerationCount(supabase, membership.institutionId);
// const limits = TIER_LIMITS[tier];

// With:
const balance = await getCreditBalance(supabase, membership.institutionId);
const credits = totalCredits(balance);
```

Update the "Usage this month" card to show:
```
Credits: 7 remaining
  2 monthly (resets 15 Jan)
  5 purchased

[Buy Credits]
```

- [ ] **Step 2: Commit**

```bash
git add src/app/workspace/page.tsx
git commit -m "feat: dashboard shows credit balance instead of monthly count"
```

---

### Task 9: Update Subscription Page with Credit Packs

**Files:**
- Modify: `src/app/workspace/settings/subscription/page.tsx`

- [ ] **Step 1: Add credit packs section and update tier features**

Add to the subscription page:
1. Update tier cards to show credit-based features (from new `TIER_LIMITS`)
2. Add "Credit Packs" section below the tier cards with Starter/Standard/Bulk options
3. Each pack has a "Buy" button that calls `POST /api/credits/purchase`
4. Show current credit balance at top

The credit pack cards:
```tsx
<div className="grid gap-4 sm:grid-cols-3">
  {packs.map((pack) => (
    <Card key={pack.id}>
      <p className="type-title-large font-semibold">{pack.credits} Credits</p>
      <p className="type-headline-small font-bold">RM {pack.priceMyr.toFixed(2)}</p>
      <p className="type-body-small text-[var(--md-sys-color-on-surface-variant)]">
        RM {(pack.priceMyr / pack.credits).toFixed(2)} per credit
      </p>
      <BuyPackButton packId={pack.id} />
    </Card>
  ))}
</div>
```

- [ ] **Step 2: Create BuyPackButton client component**

```typescript
// src/app/workspace/settings/subscription/buy-pack-button.tsx
"use client";

import { useState } from "react";
import { Button } from "@/components/m3/button";

export function BuyPackButton({ packId }: { packId: string }) {
  const [loading, setLoading] = useState(false);

  async function handleBuy() {
    setLoading(true);
    try {
      const res = await fetch("/api/credits/purchase", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ packId }),
      });
      const data = await res.json();
      if (data.url) {
        window.location.href = data.url;
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <Button variant="filled" onClick={handleBuy} disabled={loading}>
      {loading ? "Processing…" : "Buy"}
    </Button>
  );
}
```

- [ ] **Step 3: Commit**

```bash
git add src/app/workspace/settings/subscription/page.tsx src/app/workspace/settings/subscription/buy-pack-button.tsx
git commit -m "feat: subscription page shows credit packs with buy buttons"
```

---

### Task 10: Update Pricing Page

**Files:**
- Modify: `src/app/pricing/page.tsx`

- [ ] **Step 1: Update pricing page with credit model**

Replace the feature comparison table with the new credit-based features:
- Change "Free generations" row to "Credits included"
- Add "Buy credit packs" row (Yes for all)
- Update WhatsApp/Drive/Editor rows per new tier gates
- Add "JARVIS AI chat" row (No / 500K tokens / 2M tokens)
- Add credit packs section below the tier cards
- Remove any mention of "per month" for free tier generations
- Never show per-generation cost

Update FAQ:
- "What are credits?" — 1 credit = 1 coursefile generation (7 documents). Credits from packs never expire.
- "Can I buy credits without subscribing?" — Yes, credit packs are available to all users including free tier.

- [ ] **Step 2: Commit**

```bash
git add src/app/pricing/page.tsx
git commit -m "feat: pricing page updated with credit packs and new feature matrix"
```

---

### Task 11: Feature Gate Enforcement

**Files:**
- Modify: `src/app/api/coursefiles/download/route.ts`
- Modify: `src/app/api/coursefiles/edit/route.ts`
- Modify: `src/components/chat/jarvis-fab.tsx`
- Modify: `src/components/layout/app-shell.tsx`

- [ ] **Step 1: Update download API to use TIER_LIMITS**

Replace hardcoded `tier === "free"` check with:

```typescript
import { TIER_LIMITS } from "@/lib/tenant/types";

const limits = TIER_LIMITS[tenantConfig.tier];
// For PDF: always allowed
// For DOCX: check canDownloadDocx
const format = url.searchParams.get("format") ?? "docx";
if (format !== "pdf" && !limits.canDownloadDocx) {
  return jsonError(403, "upgrade_required", "DOCX download requires Basic or Pro plan.");
}
```

- [ ] **Step 2: Update edit API to use TIER_LIMITS**

Replace hardcoded check with:

```typescript
const limits = TIER_LIMITS[tenantConfig.tier];
if (!limits.canEdit) {
  return jsonError(403, "upgrade_required", "Document editing requires Basic or Pro plan.");
}
```

- [ ] **Step 3: Hide JARVIS for free tier**

In `src/components/layout/app-shell.tsx`, the JARVIS nav item should be hidden for free tier. Pass `canChat` from the layout:

The workspace layout (`src/app/workspace/layout.tsx`) already loads `tenantConfig`. Pass `tier` to AppShell, and in AppShell filter nav items based on tier.

Simpler approach: in `app-shell.tsx`, always show JARVIS in nav but when clicked, the JARVIS page checks `canChat` and shows an upgrade prompt instead of the chat.

- [ ] **Step 4: Commit**

```bash
git add src/app/api/coursefiles/download/route.ts src/app/api/coursefiles/edit/route.ts src/components/layout/app-shell.tsx
git commit -m "feat: enforce feature gates from TIER_LIMITS across download, edit, chat"
```

---

### Task 12: Subscription Renewal Grants Monthly Credits

**Files:**
- Modify: `src/app/api/subscription/webhook/route.ts`
- Modify: `src/lib/payment/subscriptions.ts`

- [ ] **Step 1: Grant monthly credits on subscription activation/renewal**

In the subscription webhook handler, after `activateSubscription()` or `extendPeriod()`:

```typescript
import { grantMonthlyCredits } from "@/lib/credits/balance";
import { TIER_LIMITS } from "@/lib/tenant/types";

// After subscription is activated:
const limits = TIER_LIMITS[tier];
await grantMonthlyCredits(supabase, institutionId, limits.monthlyCredits);
```

In `checkAndExpire()` (lazy expiry), when downgrading to free:

```typescript
// Reset monthly credits to 0
await supabase.from("credit_balances")
  .update({ monthly_credits: 0, monthly_reset_at: null })
  .eq("institution_id", institutionId);
```

- [ ] **Step 2: Commit**

```bash
git add src/app/api/subscription/webhook/route.ts src/lib/payment/subscriptions.ts
git commit -m "feat: grant monthly credits on subscription renewal, reset on expiry"
```

---

### Task 13: WhatsApp Credit Purchase Flow

**Files:**
- Modify: `src/lib/whatsapp/handler.ts`

- [ ] **Step 1: Handle "buy credits" keyword in WhatsApp**

In the WhatsApp handler's text routing section, before the normal JARVIS chat routing, add:

```typescript
const creditKeywords = /^(buy\s*credits?|beli\s*kredit|topup|top.up)/i;
if (creditKeywords.test(text)) {
  const { listPacks, purchasePack } = await import("@/lib/credits/packs");
  const packs = await listPacks(supabase);
  const packList = packs.map((p, i) => `${i + 1}. ${p.credits} credits — RM ${p.priceMyr.toFixed(2)}`).join("\n");
  
  await sendText(config, replyTo,
    `Credit Packs:\n\n${packList}\n\n` +
    `To buy, visit:\n${input.appUrl}/workspace/settings/subscription\n\n` +
    `Or reply with the pack number (1, 2, or 3).`);
  return;
}
```

- [ ] **Step 2: Commit**

```bash
git add src/lib/whatsapp/handler.ts
git commit -m "feat: WhatsApp 'buy credits' flow with pack listing"
```

---

### Task 14: Migration for Existing Users

**Files:**
- Create: `supabase/migrations/20261212020000_migrate_credits.sql`

- [ ] **Step 1: Write migration to seed credit balances for existing institutions**

```sql
-- For each institution, create a credit_balances row.
-- Free tier users: purchased_credits = max(0, 2 - generations_used)
-- Basic/Pro users: monthly_credits from TIER_LIMITS, purchased_credits = 0

-- Step 1: Insert credit balances for all institutions that don't have one
insert into public.credit_balances (institution_id, monthly_credits, purchased_credits)
select
  i.id,
  case
    when tc.tier = 'basic' then 2
    when tc.tier = 'pro' then 10
    else 0
  end,
  case
    when tc.tier = 'free' then greatest(0, 2 - coalesce(
      (select count(*) from public.generation_events ge where ge.institution_id = i.id and ge.status = 'completed'),
      0
    ))
    else 0
  end
from public.institutions i
left join public.tenant_config tc on tc.institution_id = i.id
where not exists (select 1 from public.credit_balances cb where cb.institution_id = i.id);

-- Step 2: Set platform token budgets based on tier
update public.tenant_config set
  platform_token_budget = case
    when tier = 'basic' then 500000
    when tier = 'pro' then 2000000
    else 0
  end,
  platform_tokens_used = 0
where platform_token_budget = 0;
```

- [ ] **Step 2: Commit**

```bash
git add supabase/migrations/20261212020000_migrate_credits.sql
git commit -m "feat: migration to seed credit balances for existing institutions"
```

---

### Task 15: Final Verification

- [ ] **Step 1: Run all tests**

```bash
pnpm verify
```
Expected: typecheck passes, lint passes, all unit tests pass.

- [ ] **Step 2: Run database tests**

```bash
pnpm test:db
```

- [ ] **Step 3: Manual smoke test checklist**

- [ ] Free user: sees 2 credits, can generate, downloads PDF only, no JARVIS
- [ ] Free user at 0 credits: blocked from generating, sees "Buy credits"
- [ ] Credit deduction: generation with 4+ docs charges 1 credit
- [ ] Credit return: generation with <4 docs returns credit
- [ ] Buy credits: HitPay payment → webhook → credits added
- [ ] Basic subscriber: gets 2 monthly credits on renewal
- [ ] Pro subscriber: gets 10 monthly credits on renewal
- [ ] Monthly credits reset on renewal, purchased don't expire
- [ ] Dashboard shows correct credit balance breakdown
- [ ] WhatsApp "buy credits" shows pack listing
- [ ] Pricing page shows new credit-based features
