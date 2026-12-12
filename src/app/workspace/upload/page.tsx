import "server-only";
import type { Metadata } from "next";
import Link from "next/link";
import { requireMembership } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { getTenantConfig, createTenantConfig } from "@/lib/tenant/config";
import { getMonthlyGenerationCount } from "@/lib/tenant/events";
import { TIER_LIMITS } from "@/lib/tenant/types";
import { Stepper, Icon, Button } from "@/components/m3";
import { FileUpload } from "@/components/app/file-upload";

export const metadata: Metadata = { title: "Upload Table 4" };

export default async function UploadPage() {
  const membership = await requireMembership();
  const supabase = await createClient();

  let config = await getTenantConfig(supabase, membership.institutionId);
  if (!config) {
    config = await createTenantConfig(supabase, membership.institutionId);
  }

  const monthlyCount = await getMonthlyGenerationCount(supabase, membership.institutionId);
  const limits = TIER_LIMITS[config.tier];
  // TODO: replace with credit check (Task 3+)
  const creditCap = limits.monthlyCredits + limits.freeCredits; // 0 /* TODO: credit check */
  const isUnlimited = creditCap === 0;
  const remaining = isUnlimited ? null : creditCap - monthlyCount;
  const overLimit = !isUnlimited && monthlyCount >= creditCap;

  return (
    <div className="max-w-2xl mx-auto grid gap-6 p-4 sm:p-6">
      <header>
        <h1 className="text-[32px] leading-[40px] font-normal text-[var(--md-sys-color-on-surface)]">
          Upload Table 4
        </h1>
        <p className="text-[16px] leading-[24px] text-[var(--md-sys-color-on-surface-variant)] mt-1">
          Upload your Table 4 (Word or Excel) and JARVIS Table 4 will generate 7 MQA-compliant coursefile
          documents automatically.
        </p>
      </header>

      <Stepper steps={["Upload", "Review", "Generate"]} current={0} />

      {overLimit ? (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-[12px] bg-[var(--md-sys-color-error-container)] text-[var(--md-sys-color-on-error-container)] p-4"
        >
          <Icon name="warning" size={20} aria-hidden />
          <div className="grid gap-2">
            <p className="text-[14px] font-medium">Monthly generation limit reached</p>
            <p className="text-[14px] leading-[20px]">
              Your <strong>{config.tier}</strong> plan allows{" "}
              {creditCap} generation{creditCap === 1 ? "" : "s"} per month.
              You have used all {monthlyCount} this month.
            </p>
            <Link
              href="/workspace/settings/subscription"
              className="inline-flex items-center gap-1 text-[14px] font-medium text-[var(--md-sys-color-primary)] hover:underline"
            >
              Upgrade your plan
              <Icon name="arrow_forward" size={18} aria-hidden />
            </Link>
          </div>
        </div>
      ) : (
        <FileUpload canGenerate={!overLimit} />
      )}

      {!overLimit && remaining !== null && (
        <p className="text-[12px] leading-[16px] text-[var(--md-sys-color-on-surface-variant)]">
          {remaining} generation{remaining === 1 ? "" : "s"} remaining this month on your{" "}
          <strong>{config.tier}</strong> plan.{" "}
          <Link
            href="/workspace/settings/subscription"
            className="text-[var(--md-sys-color-primary)] hover:underline"
          >
            Upgrade
          </Link>
        </p>
      )}

      {!overLimit && isUnlimited && (
        <p className="text-[12px] leading-[16px] text-[var(--md-sys-color-on-surface-variant)]">
          Unlimited generations on your <strong>{config.tier}</strong> plan.
        </p>
      )}
    </div>
  );
}
