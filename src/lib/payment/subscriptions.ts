import type { SupabaseClient } from "@supabase/supabase-js";
import type { Tier } from "@/lib/tenant/types";
import { updateTenantConfig } from "@/lib/tenant/config";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type SubscriptionStatus = "active" | "past_due" | "cancelled" | "expired";

export interface Subscription {
  id: string;
  institutionId: string;
  tier: Tier;
  status: SubscriptionStatus;
  autoRenew: boolean;
  hitpayRecurringId: string | null;
  currentPeriodStart: string;
  currentPeriodEnd: string;
  cancelledAt: string | null;
  createdAt: string;
  updatedAt: string;
}

// ---------------------------------------------------------------------------
// Pure helpers — no "server-only" so they can be unit-tested
// ---------------------------------------------------------------------------

export const PERIOD_DAYS = 30;

/** Returns a new Date that is PERIOD_DAYS days after `start`. */
export function periodEnd(start: Date): Date {
  const d = new Date(start.getTime());
  d.setUTCDate(d.getUTCDate() + PERIOD_DAYS);
  return d;
}

/**
 * Returns true when a subscription should be treated as expired.
 * A subscription is considered expired if:
 *   - it is not auto-renewing
 *   - its status is not already "expired" or "cancelled"
 *   - the current time is past `currentPeriodEnd`
 */
export function isExpired(
  sub: Pick<Subscription, "currentPeriodEnd" | "autoRenew" | "status">,
  now: Date = new Date(),
): boolean {
  if (sub.autoRenew) return false;
  if (sub.status === "expired" || sub.status === "cancelled") return false;
  return now > new Date(sub.currentPeriodEnd);
}

// ---------------------------------------------------------------------------
// Private row mapper
// ---------------------------------------------------------------------------

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnySupabase = SupabaseClient<any, any, any>;

function rowToSubscription(row: Record<string, unknown>): Subscription {
  return {
    id: row["id"] as string,
    institutionId: row["institution_id"] as string,
    tier: (row["tier"] as Tier) ?? "free",
    status: (row["status"] as SubscriptionStatus) ?? "active",
    autoRenew: (row["auto_renew"] as boolean) ?? false,
    hitpayRecurringId: (row["hitpay_recurring_id"] as string | null) ?? null,
    currentPeriodStart: row["current_period_start"] as string,
    currentPeriodEnd: row["current_period_end"] as string,
    cancelledAt: (row["cancelled_at"] as string | null) ?? null,
    createdAt: row["created_at"] as string,
    updatedAt: row["updated_at"] as string,
  };
}

// ---------------------------------------------------------------------------
// DB operations
// ---------------------------------------------------------------------------

/**
 * Fetch the most recent non-free subscription for an institution.
 * Returns null if none found.
 */
export async function getActiveSubscription(
  supabase: AnySupabase,
  institutionId: string,
): Promise<Subscription | null> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any)
    .from("subscriptions")
    .select("*")
    .eq("institution_id", institutionId)
    .in("status", ["active", "past_due", "cancelled"])
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) throw new Error(`Failed to fetch subscription: ${error.message}`);
  if (!data) return null;
  return rowToSubscription(data as Record<string, unknown>);
}

/**
 * Create a new active subscription (or reactivate an existing one) and sync
 * the tier to `tenant_config`.
 */
export async function activateSubscription(
  supabase: AnySupabase,
  institutionId: string,
  tier: Tier,
): Promise<Subscription> {
  const now = new Date();
  const end = periodEnd(now);

  const payload = {
    institution_id: institutionId,
    tier,
    status: "active" as SubscriptionStatus,
    auto_renew: false,
    hitpay_recurring_id: null,
    current_period_start: now.toISOString(),
    current_period_end: end.toISOString(),
    cancelled_at: null,
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any)
    .from("subscriptions")
    .insert(payload)
    .select("*")
    .single();

  if (error) throw new Error(`Failed to create subscription: ${error.message}`);

  // Sync tier to tenant config
  await updateTenantConfig(supabase, institutionId, { tier });

  return rowToSubscription(data as Record<string, unknown>);
}

/** Enable auto-renewal and store the HitPay recurring billing ID. */
export async function enableAutoRenew(
  supabase: AnySupabase,
  subscriptionId: string,
  hitpayRecurringId: string,
): Promise<void> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error } = await (supabase as any)
    .from("subscriptions")
    .update({
      auto_renew: true,
      hitpay_recurring_id: hitpayRecurringId,
    })
    .eq("id", subscriptionId);

  if (error) throw new Error(`Failed to enable auto-renew: ${error.message}`);
}

/** Disable auto-renewal, cancel the subscription, and record the timestamp. */
export async function disableAutoRenew(
  supabase: AnySupabase,
  subscriptionId: string,
): Promise<void> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error } = await (supabase as any)
    .from("subscriptions")
    .update({
      auto_renew: false,
      status: "cancelled" as SubscriptionStatus,
      cancelled_at: new Date().toISOString(),
    })
    .eq("id", subscriptionId);

  if (error) throw new Error(`Failed to disable auto-renew: ${error.message}`);
}

/** Extend the subscription period by PERIOD_DAYS from now and set status to active. */
export async function extendPeriod(
  supabase: AnySupabase,
  subscriptionId: string,
): Promise<void> {
  const now = new Date();
  const end = periodEnd(now);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error } = await (supabase as any)
    .from("subscriptions")
    .update({
      status: "active" as SubscriptionStatus,
      current_period_start: now.toISOString(),
      current_period_end: end.toISOString(),
    })
    .eq("id", subscriptionId);

  if (error) throw new Error(`Failed to extend subscription period: ${error.message}`);
}

/**
 * Lazy expiry check: if the subscription is expired, mark it as expired in the
 * DB and reset the institution's tier to "free".
 */
export async function checkAndExpire(
  supabase: AnySupabase,
  institutionId: string,
): Promise<void> {
  const sub = await getActiveSubscription(supabase, institutionId);
  if (!sub) return;
  if (!isExpired(sub)) return;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error } = await (supabase as any)
    .from("subscriptions")
    .update({ status: "expired" as SubscriptionStatus })
    .eq("id", sub.id);

  if (error) throw new Error(`Failed to expire subscription: ${error.message}`);

  await updateTenantConfig(supabase, institutionId, { tier: "free" });

  // Reset monthly credits — free tier has none.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await (supabase as any)
    .from("credit_balances")
    .update({ monthly_credits: 0, monthly_reset_at: null, updated_at: new Date().toISOString() })
    .eq("institution_id", institutionId);
}
