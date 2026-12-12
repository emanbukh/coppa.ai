import "server-only";
import type { Metadata } from "next";
import Link from "next/link";
import { requireMembership } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { getTenantConfig, createTenantConfig } from "@/lib/tenant/config";
import { getCreditBalance, totalCredits } from "@/lib/credits/balance";
import { Stepper, Icon } from "@/components/m3";
import { FileUpload } from "@/components/app/file-upload";
import { GenerationStatus } from "@/components/app/generation-status";

export const metadata: Metadata = { title: "Upload Table 4" };

export default async function UploadPage() {
  const membership = await requireMembership();
  const supabase = await createClient();

  let config = await getTenantConfig(supabase, membership.institutionId);
  if (!config) {
    config = await createTenantConfig(supabase, membership.institutionId);
  }

  const balance = await getCreditBalance(supabase, membership.institutionId);
  const remaining = totalCredits(balance);
  const overLimit = remaining < 1;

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

      <GenerationStatus />

      <Stepper steps={["Upload", "Review", "Generate"]} current={0} />

      {overLimit ? (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-[12px] bg-[var(--md-sys-color-error-container)] text-[var(--md-sys-color-on-error-container)] p-4"
        >
          <Icon name="warning" size={20} aria-hidden />
          <div className="grid gap-2">
            <p className="text-[14px] font-medium">No credits remaining</p>
            <p className="text-[14px] leading-[20px]">
              You have no credits remaining. Purchase more credits or upgrade your{" "}
              <strong>{config.tier}</strong> plan to continue generating documents.
            </p>
            <Link
              href="/workspace/settings/subscription"
              className="inline-flex items-center gap-1 text-[14px] font-medium text-[var(--md-sys-color-primary)] hover:underline"
            >
              Buy credits or upgrade
              <Icon name="arrow_forward" size={18} aria-hidden />
            </Link>
          </div>
        </div>
      ) : (
        <FileUpload canGenerate={!overLimit} />
      )}

      {!overLimit && (
        <p className="text-[12px] leading-[16px] text-[var(--md-sys-color-on-surface-variant)]">
          {remaining} credit{remaining === 1 ? "" : "s"} remaining
          {balance.monthly_credits > 0 && balance.purchased_credits > 0
            ? ` (${balance.monthly_credits} monthly + ${balance.purchased_credits} purchased)`
            : balance.monthly_credits > 0
              ? " (monthly)"
              : " (purchased)"}
          .{" "}
          <Link
            href="/workspace/settings/subscription"
            className="text-[var(--md-sys-color-primary)] hover:underline"
          >
            Buy credits
          </Link>
        </p>
      )}
    </div>
  );
}
