import "server-only";

import { Suspense } from "react";
import type { Metadata } from "next";
import { requireMembership } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { createTenantConfig, getTenantConfig } from "@/lib/tenant/config";
import { getMonthlyGenerationCount } from "@/lib/tenant/events";
import { TIER_LIMITS, type Tier } from "@/lib/tenant/types";
import { Card } from "@/components/m3/card";
import { Icon } from "@/components/m3/icon";
import { getActiveSubscription, checkAndExpire } from "@/lib/payment/subscriptions";
import { listPayments } from "@/lib/payment/payments";
import { listInvoices } from "@/lib/payment/invoices";
import { PaymentBanner } from "./payment-banner";
import { UpgradeButton } from "./upgrade-button";
import { AutoRenewToggle } from "./auto-renew-toggle";
import { PaymentHistory } from "./payment-history";

export const metadata: Metadata = { title: "Subscription" };

interface TierDef {
  id: Tier;
  name: string;
  price: string;
  priceNote: string;
  features: string[];
}

const TIER_DEFS: TierDef[] = [
  {
    id: "free",
    name: "Free",
    price: "RM0",
    priceNote: "forever",
    features: [
      `${TIER_LIMITS.free.freeCredits} free generations`, // TODO: credit check
      "Web workspace only",
      `Up to ${TIER_LIMITS.free.maxRefs} references per document`,
      `Quality target: ${TIER_LIMITS.free.qualityTarget}%`,
    ],
  },
  {
    id: "basic",
    name: "Basic",
    price: "RM9.90",
    priceNote: "/ month",
    features: [
      `${TIER_LIMITS.basic.monthlyCredits} generations / month`, // TODO: credit check
      "WhatsApp + Google Drive + web editor",
      `Up to ${TIER_LIMITS.basic.maxRefs} references per document`,
      `Quality target: ${TIER_LIMITS.basic.qualityTarget}%`,
      `Up to ${TIER_LIMITS.basic.maxRetries} quality retries`,
    ],
  },
  {
    id: "pro",
    name: "Pro",
    price: "RM29.90",
    priceNote: "/ month",
    features: [
      "Unlimited generations",
      "WhatsApp + Google Drive + web editor",
      `Up to ${TIER_LIMITS.pro.maxRefs} references per document`,
      `Quality target: ${TIER_LIMITS.pro.qualityTarget}%`,
      `Up to ${TIER_LIMITS.pro.maxRetries} quality retries`,
    ],
  },
];

export default async function SubscriptionPage() {
  const membership = await requireMembership();
  const supabase = await createClient();

  let config = await getTenantConfig(supabase, membership.institutionId);
  if (!config) {
    config = await createTenantConfig(supabase, membership.institutionId);
  }

  const monthlyCount = await getMonthlyGenerationCount(supabase, membership.institutionId);
  const currentTier = config.tier;
  const limits = TIER_LIMITS[currentTier];
  // TODO: replace with credit check (Task 3+)
  const creditCap = limits.monthlyCredits + limits.freeCredits; // 0 /* TODO: credit check */
  const maxLabel = creditCap === 0 ? "Unlimited" : String(creditCap);

  await checkAndExpire(supabase, membership.institutionId);
  const subscription = await getActiveSubscription(supabase, membership.institutionId);
  const { data: payments } = await listPayments(supabase, membership.institutionId, { limit: 10 });
  const { data: invoices } = await listInvoices(supabase, membership.institutionId, { limit: 10 });

  return (
    <div className="grid gap-6 max-w-3xl">
      <div>
        <h1 className="text-[32px] leading-[40px] font-normal text-[var(--md-sys-color-on-surface)]">Subscription</h1>
        <p className="text-[16px] leading-[24px] text-[var(--md-sys-color-on-surface-variant)]">Your current plan and usage this month.</p>
      </div>

      <Suspense>
        <PaymentBanner />
      </Suspense>

      <Card variant="filled" className="p-6 grid gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-[16px] font-medium text-[var(--md-sys-color-on-surface)] capitalize">{currentTier} plan</span>
          <span className="inline-flex h-7 items-center rounded-full px-3 text-[12px] font-medium border border-[var(--md-sys-color-outline)] text-[var(--md-sys-color-on-surface)]">
            {monthlyCount} / {maxLabel} generations this month
          </span>
        </div>

        {creditCap > 0 && (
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
                width: `${Math.min(100, (monthlyCount / creditCap) * 100)}%`,
              }}
            />
          </div>
        )}
      </Card>

      <section aria-labelledby="plans-heading">
        <h2 id="plans-heading" className="mb-4 text-[22px] leading-[28px] font-normal text-[var(--md-sys-color-on-surface)]">
          Plans
        </h2>
        <div className="flex flex-wrap gap-4">
          {TIER_DEFS.map((tier) => {
            const isCurrent = tier.id === currentTier;
            return (
              <Card
                key={tier.id}
                variant="outlined"
                aria-label={`${tier.name} plan${isCurrent ? " (current)" : ""}`}
                className="p-6 grid gap-3 flex-1 min-w-[200px]"
                style={isCurrent ? {
                  borderColor: "var(--md-sys-color-primary)",
                  backgroundColor: "color-mix(in srgb, var(--md-sys-color-primary-container) 20%, transparent)",
                } : undefined}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[22px] leading-[28px] font-normal text-[var(--md-sys-color-on-surface)]">{tier.name}</p>
                  {isCurrent && (
                    <span className="inline-flex h-7 items-center gap-1 rounded-[8px] px-3 text-[12px] font-medium"
                      style={{
                        backgroundColor: "var(--md-sys-color-secondary-container)",
                        color: "var(--md-sys-color-on-secondary-container)",
                      }}
                    >
                      Current plan
                    </span>
                  )}
                </div>
                <p className="text-[32px] leading-[40px] font-normal tabular-nums text-[var(--md-sys-color-on-surface)]">
                  {tier.price}
                  <span className="ml-1 text-[14px] font-normal text-[var(--md-sys-color-on-surface-variant)]">
                    {tier.priceNote}
                  </span>
                </p>
                <ul className="grid gap-1.5" aria-label={`${tier.name} plan features`}>
                  {tier.features.map((feature) => (
                    <li key={feature} className="flex items-start gap-2 text-[14px] text-[var(--md-sys-color-on-surface)]">
                      <Icon name="check" size={18} className="mt-0.5 shrink-0 text-[var(--md-sys-color-primary)]" />
                      {feature}
                    </li>
                  ))}
                </ul>

                {/* Upgrade button for non-current paid tiers, downgrade not supported yet */}
                {!isCurrent && tier.id !== "free" && (
                  <div className="mt-2">
                    <UpgradeButton tier={tier.id as "basic" | "pro"} />
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      </section>

      {subscription && subscription.status !== "expired" && (
        <AutoRenewToggle
          enabled={subscription.autoRenew}
          activeUntil={subscription.currentPeriodEnd}
        />
      )}

      {subscription?.status === "active" && subscription.currentPeriodEnd && (
        <p className="text-[14px] text-[var(--md-sys-color-on-surface-variant)]">
          Active until{" "}
          <time dateTime={subscription.currentPeriodEnd}>
            {new Date(subscription.currentPeriodEnd).toLocaleDateString(undefined, {
              year: "numeric",
              month: "long",
              day: "numeric",
            })}
          </time>
          .
        </p>
      )}

      <PaymentHistory payments={payments} invoices={invoices} />
    </div>
  );
}
