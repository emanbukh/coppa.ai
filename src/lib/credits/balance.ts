import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { log } from "@/lib/log";
import { getTenantConfig } from "@/lib/tenant/config";
import { TIER_LIMITS } from "@/lib/tenant/types";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyClient = SupabaseClient<any, any, any>;

export interface CreditBalance {
  monthly_credits: number;
  purchased_credits: number;
  monthly_reset_at: string | null;
}

export function totalCredits(
  b: Pick<CreditBalance, "monthly_credits" | "purchased_credits">
): number {
  return b.monthly_credits + b.purchased_credits;
}

export function deductionSource(
  b: Pick<CreditBalance, "monthly_credits" | "purchased_credits">
): "monthly" | "purchased" | null {
  if (b.monthly_credits > 0) return "monthly";
  if (b.purchased_credits > 0) return "purchased";
  return null;
}

export async function getCreditBalance(
  supabase: AnyClient,
  institutionId: string
): Promise<CreditBalance> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data } = await (supabase as any)
    .from("credit_balances")
    .select("monthly_credits, purchased_credits, monthly_reset_at")
    .eq("institution_id", institutionId)
    .maybeSingle();

  if (data) {
    return data as CreditBalance;
  }

  // Row not found — auto-create with free-tier credits
  const config = await getTenantConfig(supabase, institutionId);
  const tier = config?.tier ?? "free";
  const freeCredits = TIER_LIMITS[tier].freeCredits;

  const newBalance: CreditBalance = {
    monthly_credits: 0,
    purchased_credits: freeCredits,
    monthly_reset_at: null,
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error: insertError } = await (supabase as any)
    .from("credit_balances")
    .insert({
      institution_id: institutionId,
      monthly_credits: newBalance.monthly_credits,
      purchased_credits: newBalance.purchased_credits,
      monthly_reset_at: newBalance.monthly_reset_at,
    });

  if (insertError) {
    // Conflict (row created by another request) or RLS — try reading again
    log.warn("credit.balance_insert_failed", { institutionId, error: insertError.message });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: retry } = await (supabase as any)
      .from("credit_balances")
      .select("monthly_credits, purchased_credits, monthly_reset_at")
      .eq("institution_id", institutionId)
      .maybeSingle();
    if (retry) return retry as CreditBalance;
    // Last resort: return zero balance rather than crashing
    return { monthly_credits: 0, purchased_credits: 0, monthly_reset_at: null };
  }

  if (freeCredits > 0) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (supabase as any).from("credit_transactions").insert({
      institution_id: institutionId,
      type: "grant_free",
      amount: freeCredits,
      credit_source: "purchased",
      description: `Free tier grant (${tier})`,
    });

    log.info("credit.grant_free", { institutionId, tier, freeCredits });
  }

  return newBalance;
}

export async function reserveCredit(
  supabase: AnyClient,
  institutionId: string,
  generationEventId: string
): Promise<{ transactionId: string; source: "monthly" | "purchased" } | null> {
  const balance = await getCreditBalance(supabase, institutionId);
  const source = deductionSource(balance);

  if (!source) {
    log.warn("credit.reserve.insufficient", { institutionId, generationEventId });
    return null;
  }

  const field = source === "monthly" ? "monthly_credits" : "purchased_credits";
  const currentValue = balance[field];

  // Optimistic concurrency: decrement only if value is still >= 1
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error: updateError, count } = await (supabase as any)
    .from("credit_balances")
    .update({ [field]: currentValue - 1, updated_at: new Date().toISOString() }, { count: "exact" })
    .eq("institution_id", institutionId)
    .gte(field, 1);

  if (updateError) {
    throw new Error(`Failed to reserve credit: ${updateError.message}`);
  }

  if (count === 0) {
    // Another request won the race — balance dropped to 0 before we updated
    log.warn("credit.reserve.race_lost", { institutionId, generationEventId });
    return null;
  }

  // generation_event_id is a UUID FK — pass null if not a valid UUID (e.g. "pending" placeholder)
  const isValidUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(generationEventId);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: txData, error: txError } = await (supabase as any)
    .from("credit_transactions")
    .insert({
      institution_id: institutionId,
      type: "reserve",
      amount: -1,
      credit_source: source,
      generation_event_id: isValidUuid ? generationEventId : null,
      description: "Credit reserved for generation",
    })
    .select("id")
    .single();

  if (txError || !txData) {
    throw new Error(`Failed to insert reserve transaction: ${txError?.message ?? "unknown"}`);
  }

  log.info("credit.reserved", { institutionId, generationEventId, source });
  return { transactionId: (txData as { id: string }).id, source };
}

export async function confirmCredit(
  supabase: AnyClient,
  institutionId: string,
  generationEventId: string
): Promise<void> {
  // Balance was already decremented at reserve time; just record confirmation
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error } = await (supabase as any).from("credit_transactions").insert({
    institution_id: institutionId,
    type: "confirm",
    amount: 0,
    generation_event_id: generationEventId,
    description: "Credit usage confirmed",
  });

  if (error) {
    throw new Error(`Failed to insert confirm transaction: ${error.message}`);
  }

  log.info("credit.confirmed", { institutionId, generationEventId });
}

export async function releaseCredit(
  supabase: AnyClient,
  institutionId: string,
  generationEventId: string,
  source: "monthly" | "purchased"
): Promise<void> {
  const field = source === "monthly" ? "monthly_credits" : "purchased_credits";

  // Read current value then increment by 1
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: current, error: readError } = await (supabase as any)
    .from("credit_balances")
    .select(field)
    .eq("institution_id", institutionId)
    .single();

  if (readError || !current) {
    throw new Error(
      `Failed to read credit balance for release: ${readError?.message ?? "not found"}`
    );
  }

  const currentValue = (current as Record<string, number>)[field] ?? 0;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error: updateError } = await (supabase as any)
    .from("credit_balances")
    .update({ [field]: currentValue + 1, updated_at: new Date().toISOString() })
    .eq("institution_id", institutionId);

  if (updateError) {
    throw new Error(`Failed to release credit: ${updateError.message}`);
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error: txError } = await (supabase as any).from("credit_transactions").insert({
    institution_id: institutionId,
    type: "release",
    amount: 1,
    credit_source: source,
    generation_event_id: generationEventId,
    description: "Credit released (generation failed or cancelled)",
  });

  if (txError) {
    throw new Error(`Failed to insert release transaction: ${txError.message}`);
  }

  log.info("credit.released", { institutionId, generationEventId, source });
}

export async function grantMonthlyCredits(
  supabase: AnyClient,
  institutionId: string,
  credits: number
): Promise<void> {
  const resetAt = new Date();
  resetAt.setDate(resetAt.getDate() + 30);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error } = await (supabase as any)
    .from("credit_balances")
    .upsert(
      {
        institution_id: institutionId,
        monthly_credits: credits,
        monthly_reset_at: resetAt.toISOString(),
        updated_at: new Date().toISOString(),
      },
      { onConflict: "institution_id" }
    );

  if (error) {
    throw new Error(`Failed to grant monthly credits: ${error.message}`);
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error: txError } = await (supabase as any).from("credit_transactions").insert({
    institution_id: institutionId,
    type: "grant_monthly",
    amount: credits,
    credit_source: "monthly",
    description: `Monthly credit grant: ${credits} credits`,
  });

  if (txError) {
    throw new Error(`Failed to insert grant_monthly transaction: ${txError.message}`);
  }

  log.info("credit.grant_monthly", { institutionId, credits, resetAt: resetAt.toISOString() });
}

export async function grantPurchasedCredits(
  supabase: AnyClient,
  institutionId: string,
  credits: number,
  paymentId: string
): Promise<void> {
  // Read current purchased_credits to add on top
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: current } = await (supabase as any)
    .from("credit_balances")
    .select("purchased_credits")
    .eq("institution_id", institutionId)
    .single();

  const existing: number =
    current != null ? ((current as Record<string, number>)["purchased_credits"] ?? 0) : 0;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error } = await (supabase as any)
    .from("credit_balances")
    .upsert(
      {
        institution_id: institutionId,
        purchased_credits: existing + credits,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "institution_id" }
    );

  if (error) {
    throw new Error(`Failed to grant purchased credits: ${error.message}`);
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error: txError } = await (supabase as any).from("credit_transactions").insert({
    institution_id: institutionId,
    type: "grant_purchase",
    amount: credits,
    credit_source: "purchased",
    payment_id: paymentId,
    description: `Purchased credit grant: ${credits} credits`,
  });

  if (txError) {
    throw new Error(`Failed to insert grant_purchase transaction: ${txError.message}`);
  }

  log.info("credit.grant_purchase", { institutionId, credits, paymentId });
}
