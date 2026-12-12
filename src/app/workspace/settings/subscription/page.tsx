import "server-only";

import { Suspense } from "react";
import type { Metadata } from "next";
import { requireMembership } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { createTenantConfig, getTenantConfig } from "@/lib/tenant/config";
import { TIER_LIMITS, type Tier } from "@/lib/tenant/types";
import { Card } from "@/components/m3/card";
import { Icon } from "@/components/m3/icon";
import { getActiveSubscription, checkAndExpire } from "@/lib/payment/subscriptions";
import { listPayments } from "@/lib/payment/payments";
import { listInvoices } from "@/lib/payment/invoices";
import { getCreditBalance, totalCredits } from "@/lib/credits/balance";
import { listPacks } from "@/lib/credits/packs";
import { PaymentBanner } from "./payment-banner";
import { UpgradeButton } from "./upgrade-button";
import { AutoRenewToggle } from "./auto-renew-toggle";
import { PaymentHistory } from "./payment-history";
import { BuyPackButton } from "./buy-pack-button";

export const metadata: Metadata = { title: "Subscription" };

interface TierFeature {
  label: string;
  included: boolean;
}

interface TierDef {
  id: Tier;
  name: string;
  price: string;
  priceNote: string;
  creditsLabel: string;
  features: TierFeature[];
}

const TIER_DEFS: TierDef[] = [
  {
    id: "free",
    name: "Free",
    price: "RM0",
    priceNote: "forever",
    creditsLabel: "2 credits (one-time)",
    features: [
      { label: "Download PDF", included: true },
      { label: "Download DOCX", included: false },
      { label: "Edit on platform", included: false },
      { label: "Google Drive delivery", included: false },
      { label: "JARVIS AI chat", included: false },
      { label: `Quality retries: ${TIER_LIMITS.free.maxRetries}`, included: false },
      { label: `Academic references: up to ${TIER_LIMITS.free.maxRefs}`, included: true },
      { label: "Cross-doc validation", included: false },
    ],
  },
  {
    id: "basic",
    name: "Basic",
    price: "RM9.90",
    priceNote: "/ month",
    creditsLabel: `+${TIER_LIMITS.basic.monthlyCredits} credits / month`,
    features: [
      { label: "Download PDF", included: true },
      { label: "Download DOCX", included: true },
      { label: "Edit on platform", included: true },
      { label: "Google Drive delivery", included: true },
      { label: "JARVIS AI chat (500K tokens/mo)", included: true },
      { label: `Quality retries: ${TIER_LIMITS.basic.maxRetries}`, included: true },
      { label: `Academic references: up to ${TIER_LIMITS.basic.maxRefs}`, included: true },
      { label: "Cross-doc validation", included: true },
    ],
  },
  {
    id: "pro",
    name: "Pro",
    price: "RM29.90",
    priceNote: "/ month",
    creditsLabel: `+${TIER_LIMITS.pro.monthlyCredits} credits / month`,
    features: [
      { label: "Download PDF", included: true },
      { label: "Download DOCX", included: true },
      { label: "Edit on platform", included: true },
      { label: "Google Drive delivery", included: true },
      { label: "JARVIS AI chat (2M tokens/mo)", included: true },
      { label: `Quality retries: ${TIER_LIMITS.pro.maxRetries}`, included: true },
      { label: `Academic references: up to ${TIER_LIMITS.pro.maxRefs}`, included: true },
      { label: "Cross-doc validation", included: true },
    ],
  },
];

function packName(credits: number): string {
  if (credits <= 5) return "Starter";
  if (credits <= 15) return "Standard";
  return "Bulk";
}

export default async function SubscriptionPage() {
  const membership = await requireMembership();
  const supabase = await createClient();

  let config = await getTenantConfig(supabase, membership.institutionId);
  if (!config) {
    config = await createTenantConfig(supabase, membership.institutionId);
  }

  const currentTier = config.tier;

  const [balance, packs] = await Promise.all([
    getCreditBalance(supabase, membership.institutionId),
    listPacks(supabase),
  ]);

  const remaining = totalCredits(balance);

  const resetDate = balance.monthly_reset_at
    ? new Date(balance.monthly_reset_at).toLocaleDateString(undefined, {
        day: "numeric",
        month: "short",
      })
    : null;

  await checkAndExpire(supabase, membership.institutionId);
  const subscription = await getActiveSubscription(supabase, membership.institutionId);
  const { data: payments } = await listPayments(supabase, membership.institutionId, { limit: 10 });
  const { data: invoices } = await listInvoices(supabase, membership.institutionId, { limit: 10 });

  return (
    <div className="grid gap-6 max-w-3xl">
      <div>
        <h1 className="text-[32px] leading-[40px] font-normal text-[var(--md-sys-color-on-surface)]">Subscription</h1>
        <p className="text-[16px] leading-[24px] text-[var(--md-sys-color-on-surface-variant)]">Your current plan and credit balance.</p>
      </div>

      <Suspense>
        <PaymentBanner />
      </Suspense>

      {/* Credit balance */}
      <Card variant="filled" className="p-6 grid gap-2">
        <p className="text-[16px] font-medium text-[var(--md-sys-color-on-surface)]">
          Credits:{" "}
          <span className="tabular-nums">{remaining}</span> remaining
        </p>
        <ul className="grid gap-1 pl-1">
          {balance.monthly_credits > 0 && (
            <li className="flex items-center gap-2 text-[14px] text-[var(--md-sys-color-on-surface-variant)]">
              <Icon name="refresh" size={18} className="shrink-0" aria-hidden />
              {balance.monthly_credits} monthly
              {resetDate ? ` (resets ${resetDate})` : ""}
            </li>
          )}
          <li className="flex items-center gap-2 text-[14px] text-[var(--md-sys-color-on-surface-variant)]">
            <Icon name="wallet" size={18} className="shrink-0" aria-hidden />
            {balance.purchased_credits} purchased
          </li>
        </ul>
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
                    <span
                      className="inline-flex h-7 items-center gap-1 rounded-[8px] px-3 text-[12px] font-medium"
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
                {/* Credits included */}
                <p className="inline-flex items-center gap-1.5 text-[13px] font-medium rounded-full px-3 py-1 w-fit"
                  style={{
                    backgroundColor: "var(--md-sys-color-primary-container)",
                    color: "var(--md-sys-color-on-primary-container)",
                  }}
                >
                  <Icon name="bolt" size={18} aria-hidden />
                  {tier.creditsLabel}
                </p>
                <ul className="grid gap-1.5" aria-label={`${tier.name} plan features`}>
                  {tier.features.map((feature) => (
                    <li key={feature.label} className="flex items-start gap-2 text-[14px] text-[var(--md-sys-color-on-surface)]">
                      {feature.included ? (
                        <Icon name="check" size={18} className="mt-0.5 shrink-0 text-[var(--md-sys-color-primary)]" aria-label="Included" />
                      ) : (
                        <Icon name="remove" size={18} className="mt-0.5 shrink-0 text-[var(--md-sys-color-outline)]" aria-label="Not included" />
                      )}
                      <span className={feature.included ? undefined : "text-[var(--md-sys-color-on-surface-variant)]"}>
                        {feature.label}
                      </span>
                    </li>
                  ))}
                </ul>

                {/* Upgrade button for non-current paid tiers */}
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

      {/* Credit Packs */}
      {packs.length > 0 && (
        <section aria-labelledby="packs-heading">
          <h2 id="packs-heading" className="mb-1 text-[22px] leading-[28px] font-normal text-[var(--md-sys-color-on-surface)]">
            Credit Packs
          </h2>
          <p className="mb-4 text-[14px] text-[var(--md-sys-color-on-surface-variant)]">
            Top up anytime. 1 credit = 1 generation (7 documents). Purchased credits never expire.
          </p>
          <div className="grid gap-4 sm:grid-cols-3">
            {packs.map((pack) => (
              <Card key={pack.id} variant="outlined" className="p-5 grid gap-3">
                <p className="text-[18px] font-medium text-[var(--md-sys-color-on-surface)]">
                  {packName(pack.credits)}
                </p>
                <div>
                  <p className="text-[28px] leading-[36px] tabular-nums font-normal text-[var(--md-sys-color-on-surface)]">
                    {pack.credits} credits
                  </p>
                  <p className="text-[14px] text-[var(--md-sys-color-on-surface-variant)]">
                    RM {pack.priceMyr.toFixed(0)}
                  </p>
                </div>
                <BuyPackButton packId={pack.id} />
              </Card>
            ))}
          </div>
        </section>
      )}

      <PaymentHistory payments={payments} invoices={invoices} />
    </div>
  );
}
