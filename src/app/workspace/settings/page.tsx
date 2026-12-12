import type { Metadata } from "next";
import { requireMembership } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { createTenantConfig, getTenantConfig } from "@/lib/tenant/config";
import { getMonthlyGenerationCount } from "@/lib/tenant/events";
import { TIER_LIMITS } from "@/lib/tenant/types";
import { Card } from "@/components/m3/card";
import { Button } from "@/components/m3/button";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsOverviewPage() {
  const membership = await requireMembership();
  const supabase = await createClient();

  let config = await getTenantConfig(supabase, membership.institutionId);
  if (!config) {
    config = await createTenantConfig(supabase, membership.institutionId);
  }

  const [monthlyCount, { count: memberCount }] = await Promise.all([
    getMonthlyGenerationCount(supabase, membership.institutionId),
    supabase.from("memberships").select("id", { count: "exact", head: true }).eq("institution_id", membership.institutionId),
  ]);

  const tier = config.tier;
  const limits = TIER_LIMITS[tier];
  // TODO: replace with credit check (Task 3+)
  const creditCap = limits.monthlyCredits + limits.freeCredits; // 0 /* TODO: credit check */
  const isUnlimited = creditCap === 0;

  return (
    <div className="grid gap-6 max-w-2xl">
      <div>
        <h1 className="text-[32px] leading-[40px] font-normal text-[var(--md-sys-color-on-surface)]">
          {membership.institutionName}
        </h1>
      </div>

      <Card variant="filled" className="p-6 grid gap-4">
        <div className="flex items-center justify-between">
          <p className="text-[16px] font-medium text-[var(--md-sys-color-on-surface)]">Plan</p>
          <span className="inline-flex h-7 items-center gap-1 rounded-[8px] px-3 text-[12px] font-medium capitalize"
            style={{
              backgroundColor: tier === "pro" ? "var(--md-score-excellent-container)" : tier === "basic" ? "var(--md-sys-color-secondary-container)" : "var(--md-sys-color-surface-container-highest)",
              color: tier === "pro" ? "var(--md-score-excellent-on)" : tier === "basic" ? "var(--md-sys-color-on-secondary-container)" : "var(--md-sys-color-on-surface-variant)",
            }}
          >
            {tier}
          </span>
        </div>

        <div className="grid gap-1.5">
          <div className="flex justify-between text-[14px] text-[var(--md-sys-color-on-surface)]">
            <span>Generations this month</span>
            <span className="tabular-nums">
              {monthlyCount}{!isUnlimited ? ` / ${creditCap}` : ""}
            </span>
          </div>
          {!isUnlimited && (
            <div
              role="meter"
              aria-label="Monthly generation usage"
              aria-valuenow={monthlyCount}
              aria-valuemin={0}
              aria-valuemax={creditCap}
              className="h-2 w-full overflow-hidden rounded-full bg-[var(--md-sys-color-surface-container-highest)]"
            >
              <div
                aria-hidden
                className="h-full rounded-full bg-[var(--md-sys-color-primary)] transition-all"
                style={{
                  width: `${Math.min(100, creditCap > 0 ? (monthlyCount / creditCap) * 100 : 0)}%`,
                }}
              />
            </div>
          )}
        </div>

        <div className="flex justify-between text-[14px] text-[var(--md-sys-color-on-surface)]">
          <span>Members</span>
          <span className="tabular-nums">{memberCount ?? 0}</span>
        </div>
      </Card>

      <div className="flex gap-3">
        <Button variant="outlined" href="/workspace/settings/subscription">
          Manage subscription
        </Button>
        <Button variant="tonal" href="/workspace/settings/members">
          Manage members
        </Button>
      </div>
    </div>
  );
}
