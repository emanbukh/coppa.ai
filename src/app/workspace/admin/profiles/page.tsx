import "server-only";

import type { Metadata } from "next";
import Link from "next/link";
import { requireMembership } from "@/lib/auth/dal";
import { TIER_LIMITS } from "@/lib/tenant/types";
import { Card } from "@/components/m3/card";
import { Icon } from "@/components/m3/icon";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Document Profiles" };

const DOC_PROFILES = [
  {
    id: "table4",
    title: "Table 4 Improvement",
    icon: "assignment_turned_in",
    sections: 5,
    description: "Course info, CLOs, SLT, compliance findings",
  },
  {
    id: "textbook",
    title: "Textbook Outline",
    icon: "menu_book",
    sections: 3,
    description: "14 chapters, learning objectives, references",
  },
  {
    id: "lesson_plan",
    title: "Lesson Plan",
    icon: "calendar_today",
    sections: 5,
    description: "14 weeks, activities, assessment briefs",
  },
  {
    id: "jsu",
    title: "JSU CLO-PLO Analysis",
    icon: "account_tree",
    sections: 7,
    description: "Weighted mark matrix, item-level mapping, coverage",
  },
  {
    id: "cap",
    title: "Course Assessment Plan",
    icon: "check_box",
    sections: 4,
    description: "Rubrics, 4 performance levels, criteria",
  },
  {
    id: "teaching_activities",
    title: "Teaching Activities",
    icon: "group",
    sections: 6,
    description: "14 weeks, pedagogical methods, SLT-aware",
  },
  {
    id: "cqi",
    title: "CQI Report",
    icon: "trending_up",
    sections: 8,
    description: "Attainment, action plan, triggers, 65% benchmark",
  },
];

export default async function ProfilesPage() {
  // requireMembership handled by admin layout — called here for context only
  await requireMembership();

  return (
    <div className="grid gap-6 max-w-5xl">
      <div className="flex items-center gap-3">
        <Link
          href="/workspace/admin"
          className="inline-flex items-center gap-1.5 text-[14px] font-medium text-[var(--md-sys-color-on-surface-variant)] hover:text-[var(--md-sys-color-on-surface)] focus-visible:outline-2 focus-visible:outline-offset-2"
          aria-label="Back to Admin Dashboard"
        >
          <Icon name="arrow_back" size={20} aria-hidden />
        </Link>
        <div>
          <h1 className="text-[32px] leading-[40px] font-normal text-[var(--md-sys-color-on-surface)]">
            Document Profiles
          </h1>
          <p className="text-[16px] leading-[24px] text-[var(--md-sys-color-on-surface-variant)]">
            Generation configuration for each document type. Read-only — profiles are defined in code.
          </p>
        </div>
      </div>

      {/* Tier quality targets reference */}
      <Card variant="filled" className="p-5 grid gap-3">
        <div className="flex items-center gap-2">
          <Icon name="tune" size={20} className="text-[var(--md-sys-color-primary)]" aria-hidden />
          <p className="text-[16px] font-medium text-[var(--md-sys-color-on-surface)]">Tier Limits</p>
        </div>
        <div className="overflow-x-auto">
          <table className="text-[13px] w-full" aria-label="Tier limits by plan">
            <thead>
              <tr>
                {["Tier", "Quality Target", "Max Retries", "Monthly Credits", "Free Credits"].map((h) => (
                  <th
                    key={h}
                    scope="col"
                    className="pb-2 pr-6 text-left font-medium text-[var(--md-sys-color-on-surface-variant)] whitespace-nowrap"
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(["free", "basic", "pro"] as const).map((tier) => {
                const limits = TIER_LIMITS[tier];
                return (
                  <tr key={tier}>
                    <td className="py-1.5 pr-6 font-medium text-[var(--md-sys-color-on-surface)] capitalize">{tier}</td>
                    <td className="py-1.5 pr-6 tabular-nums text-[var(--md-sys-color-on-surface)]">{limits.qualityTarget}%</td>
                    <td className="py-1.5 pr-6 tabular-nums text-[var(--md-sys-color-on-surface)]">{limits.maxRetries}</td>
                    <td className="py-1.5 pr-6 tabular-nums text-[var(--md-sys-color-on-surface)]">{limits.monthlyCredits}</td>
                    <td className="py-1.5 pr-6 tabular-nums text-[var(--md-sys-color-on-surface)]">{limits.freeCredits}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Profile cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {DOC_PROFILES.map((profile) => (
          <Card key={profile.id} variant="outlined" className="p-6 grid gap-4">
            <div className="flex items-start gap-4">
              <div
                className="size-12 rounded-full flex items-center justify-center shrink-0"
                style={{
                  backgroundColor: "var(--md-sys-color-primary-container)",
                  color: "var(--md-sys-color-on-primary-container)",
                }}
              >
                <Icon name={profile.icon} size={24} aria-hidden />
              </div>
              <div className="grid gap-1 min-w-0">
                <p className="text-[16px] font-medium leading-[24px] text-[var(--md-sys-color-on-surface)]">
                  {profile.title}
                </p>
                <p className="text-[13px] text-[var(--md-sys-color-on-surface-variant)] leading-[18px]">
                  {profile.description}
                </p>
              </div>
            </div>

            <dl className="grid gap-2 border-t pt-4" style={{ borderColor: "var(--md-sys-color-outline-variant)" }}>
              <div className="flex items-center justify-between">
                <dt className="text-[13px] text-[var(--md-sys-color-on-surface-variant)]">Sections</dt>
                <dd className="text-[13px] font-medium text-[var(--md-sys-color-on-surface)] tabular-nums">{profile.sections}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-[13px] text-[var(--md-sys-color-on-surface-variant)]">Quality target (free)</dt>
                <dd className="text-[13px] font-medium text-[var(--md-sys-color-on-surface)] tabular-nums">{TIER_LIMITS.free.qualityTarget}%</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-[13px] text-[var(--md-sys-color-on-surface-variant)]">Quality target (basic/pro)</dt>
                <dd className="text-[13px] font-medium text-[var(--md-sys-color-on-surface)] tabular-nums">{TIER_LIMITS.basic.qualityTarget}%</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-[13px] text-[var(--md-sys-color-on-surface-variant)]">Max retries (free / basic / pro)</dt>
                <dd className="text-[13px] font-medium text-[var(--md-sys-color-on-surface)] tabular-nums">
                  {TIER_LIMITS.free.maxRetries} / {TIER_LIMITS.basic.maxRetries} / {TIER_LIMITS.pro.maxRetries}
                </dd>
              </div>
            </dl>
          </Card>
        ))}
      </div>
    </div>
  );
}
