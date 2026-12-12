import "server-only";

import type { Metadata } from "next";
import Link from "next/link";
import { requireMembership } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { getCreditBalance, totalCredits } from "@/lib/credits/balance";
import { Card } from "@/components/m3/card";
import { Icon } from "@/components/m3/icon";
import { ScoreRing } from "@/components/m3/score-ring";
import { StatusChip } from "@/components/m3/status-chip";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Admin Dashboard" };

type GenerationStatus = "started" | "extracting" | "searching" | "generating" | "completed" | "failed";

interface GenerationEvent {
  id: string;
  course_code: string | null;
  course_name: string | null;
  status: GenerationStatus;
  documents_generated: number | null;
  avg_quality_score: number | null;
  total_tokens: number | null;
  cost_myr: number | null;
  duration_ms: number | null;
  channel: string | null;
  model: string | null;
  started_at: string;
  completed_at: string | null;
}

function formatTokens(n: number | null): string {
  if (n == null) return "—";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

function formatDuration(ms: number | null): string {
  if (ms == null) return "—";
  const totalSec = Math.round(ms / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  if (m === 0) return `${s}s`;
  return `${m}m ${s}s`;
}

function statusToVariant(status: GenerationStatus): "completed" | "processing" | "failed" | "needs-review" {
  if (status === "completed") return "completed";
  if (status === "failed") return "failed";
  return "processing";
}

const DOC_PROFILES = [
  { id: "table4", title: "Table 4 Improvement", icon: "assignment_turned_in", sections: 5, description: "Course info, CLOs, SLT, compliance findings" },
  { id: "textbook", title: "Textbook Outline", icon: "menu_book", sections: 3, description: "14 chapters, learning objectives, references" },
  { id: "lesson_plan", title: "Lesson Plan", icon: "calendar_today", sections: 5, description: "14 weeks, activities, assessment briefs" },
  { id: "jsu", title: "JSU CLO-PLO Analysis", icon: "account_tree", sections: 7, description: "Weighted mark matrix, item-level mapping, coverage" },
  { id: "cap", title: "Course Assessment Plan", icon: "check_box", sections: 4, description: "Rubrics, 4 performance levels, criteria" },
  { id: "teaching_activities", title: "Teaching Activities", icon: "group", sections: 6, description: "14 weeks, pedagogical methods, SLT-aware" },
  { id: "cqi", title: "CQI Report", icon: "trending_up", sections: 8, description: "Attainment, action plan, triggers, 65% benchmark" },
];

export default async function AdminPage() {
  const membership = await requireMembership();
  const supabase = await createClient();

  // Section A: stats
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;
  const [
    { count: totalCount },
    { count: completedCount },
    { count: failedCount },
    { data: scoreRow },
    { data: tokensRow },
    { data: costRow },
  ] = await Promise.all([
    db.from("generation_events").select("*", { count: "exact", head: true }).eq("institution_id", membership.institutionId) as Promise<{ count: number | null }>,
    db.from("generation_events").select("*", { count: "exact", head: true }).eq("institution_id", membership.institutionId).eq("status", "completed") as Promise<{ count: number | null }>,
    db.from("generation_events").select("*", { count: "exact", head: true }).eq("institution_id", membership.institutionId).eq("status", "failed") as Promise<{ count: number | null }>,
    db.from("generation_events").select("avg_quality_score").eq("institution_id", membership.institutionId).eq("status", "completed") as Promise<{ data: Array<{ avg_quality_score: number | null }> | null }>,
    db.from("generation_events").select("total_tokens").eq("institution_id", membership.institutionId) as Promise<{ data: Array<{ total_tokens: number | null }> | null }>,
    db.from("generation_events").select("cost_myr").eq("institution_id", membership.institutionId) as Promise<{ data: Array<{ cost_myr: number | null }> | null }>,
  ]);

  const avgScore = scoreRow && scoreRow.length > 0
    ? Math.round(scoreRow.reduce((sum, r) => sum + (r.avg_quality_score ?? 0), 0) / scoreRow.length)
    : null;
  const sumTokens = tokensRow ? tokensRow.reduce((sum, r) => sum + (r.total_tokens ?? 0), 0) : 0;
  const sumCost = costRow ? costRow.reduce((sum, r) => sum + (r.cost_myr ?? 0), 0) : 0;

  // Section B: credit balance
  const balance = await getCreditBalance(supabase, membership.institutionId);
  const remaining = totalCredits(balance);

  // Section C: recent generations
  const { data: events } = await db
    .from("generation_events")
    .select("id, course_code, course_name, status, documents_generated, avg_quality_score, total_tokens, cost_myr, duration_ms, channel, model, started_at, completed_at")
    .eq("institution_id", membership.institutionId)
    .order("started_at", { ascending: false })
    .limit(20) as { data: GenerationEvent[] | null };

  return (
    <div className="grid gap-8 max-w-6xl">
      <div>
        <h1 className="text-[32px] leading-[40px] font-normal text-[var(--md-sys-color-on-surface)]">
          Admin Dashboard
        </h1>
        <p className="text-[16px] leading-[24px] text-[var(--md-sys-color-on-surface-variant)]">
          System overview for {membership.institutionName}.
        </p>
      </div>

      {/* Section A: System Overview */}
      <section aria-labelledby="overview-heading">
        <h2 id="overview-heading" className="mb-4 text-[22px] leading-[28px] font-normal text-[var(--md-sys-color-on-surface)]">
          System Overview
        </h2>
        <div className="grid gap-4 grid-cols-2 sm:grid-cols-3 lg:grid-cols-6">
          <Card variant="filled" className="p-5 grid gap-1">
            <p className="text-[12px] font-medium uppercase tracking-[0.5px] text-[var(--md-sys-color-on-surface-variant)]">
              Total Generations
            </p>
            <p className="text-[32px] leading-[40px] tabular-nums font-normal text-[var(--md-sys-color-on-surface)]">
              {totalCount ?? 0}
            </p>
          </Card>

          <Card variant="filled" className="p-5 grid gap-1" style={{ backgroundColor: "color-mix(in srgb, var(--md-score-excellent-container) 60%, transparent)" }}>
            <p className="text-[12px] font-medium uppercase tracking-[0.5px] text-[var(--md-sys-color-on-surface-variant)]">
              Completed
            </p>
            <p className="text-[32px] leading-[40px] tabular-nums font-normal" style={{ color: "var(--md-score-excellent)" }}>
              {completedCount ?? 0}
            </p>
          </Card>

          <Card
            variant="filled"
            className="p-5 grid gap-1"
            style={(failedCount ?? 0) > 0 ? { backgroundColor: "color-mix(in srgb, var(--md-sys-color-error-container) 60%, transparent)" } : undefined}
          >
            <p className="text-[12px] font-medium uppercase tracking-[0.5px] text-[var(--md-sys-color-on-surface-variant)]">
              Failed
            </p>
            <p
              className="text-[32px] leading-[40px] tabular-nums font-normal"
              style={{ color: (failedCount ?? 0) > 0 ? "var(--md-sys-color-error)" : "var(--md-sys-color-on-surface)" }}
            >
              {failedCount ?? 0}
            </p>
          </Card>

          <Card variant="filled" className="p-5 flex items-center gap-3">
            {avgScore != null ? (
              <>
                <ScoreRing score={avgScore} size={40} />
                <div>
                  <p className="text-[12px] font-medium uppercase tracking-[0.5px] text-[var(--md-sys-color-on-surface-variant)]">
                    Avg Score
                  </p>
                  <p className="text-[16px] leading-[24px] tabular-nums text-[var(--md-sys-color-on-surface)]">
                    {avgScore}%
                  </p>
                </div>
              </>
            ) : (
              <div>
                <p className="text-[12px] font-medium uppercase tracking-[0.5px] text-[var(--md-sys-color-on-surface-variant)]">
                  Avg Score
                </p>
                <p className="text-[32px] leading-[40px] text-[var(--md-sys-color-on-surface)]">—</p>
              </div>
            )}
          </Card>

          <Card variant="filled" className="p-5 grid gap-1">
            <p className="text-[12px] font-medium uppercase tracking-[0.5px] text-[var(--md-sys-color-on-surface-variant)]">
              Total Tokens
            </p>
            <p className="text-[32px] leading-[40px] tabular-nums font-normal text-[var(--md-sys-color-on-surface)]">
              {formatTokens(sumTokens)}
            </p>
          </Card>

          <Card variant="filled" className="p-5 grid gap-1">
            <p className="text-[12px] font-medium uppercase tracking-[0.5px] text-[var(--md-sys-color-on-surface-variant)]">
              Total Cost
            </p>
            <p className="text-[28px] leading-[36px] tabular-nums font-normal text-[var(--md-sys-color-on-surface)]">
              RM {sumCost.toFixed(2)}
            </p>
          </Card>
        </div>
      </section>

      {/* Section B: Credit Balance */}
      <section aria-labelledby="credits-heading">
        <h2 id="credits-heading" className="mb-4 text-[22px] leading-[28px] font-normal text-[var(--md-sys-color-on-surface)]">
          Credit Balance
        </h2>
        <Card variant="outlined" className="p-6 grid gap-3 max-w-sm">
          <div className="flex items-center gap-2">
            <Icon name="bolt" size={24} className="text-[var(--md-sys-color-primary)]" aria-hidden />
            <p className="text-[22px] leading-[28px] font-normal text-[var(--md-sys-color-on-surface)]">
              {remaining} <span className="text-[16px] text-[var(--md-sys-color-on-surface-variant)]">credits remaining</span>
            </p>
          </div>
          <ul className="grid gap-1.5 pl-1">
            <li className="flex items-center gap-2 text-[14px] text-[var(--md-sys-color-on-surface-variant)]">
              <Icon name="refresh" size={18} aria-hidden />
              Monthly: {balance.monthly_credits}
            </li>
            <li className="flex items-center gap-2 text-[14px] text-[var(--md-sys-color-on-surface-variant)]">
              <Icon name="wallet" size={18} aria-hidden />
              Purchased: {balance.purchased_credits}
            </li>
          </ul>
          <Link
            href="/workspace/settings/subscription"
            className="inline-flex items-center gap-1.5 text-[14px] font-medium text-[var(--md-sys-color-primary)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 w-fit"
          >
            Manage subscription
            <Icon name="arrow_forward" size={18} aria-hidden />
          </Link>
        </Card>
      </section>

      {/* Section C: Recent Generations */}
      <section aria-labelledby="recent-heading">
        <div className="flex items-center justify-between mb-4">
          <h2 id="recent-heading" className="text-[22px] leading-[28px] font-normal text-[var(--md-sys-color-on-surface)]">
            Recent Generations
          </h2>
          <Link
            href="/workspace/admin/generations"
            className="inline-flex items-center gap-1.5 text-[14px] font-medium text-[var(--md-sys-color-primary)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            View all
            <Icon name="arrow_forward" size={18} aria-hidden />
          </Link>
        </div>
        {events && events.length > 0 ? (
          <div className="overflow-x-auto rounded-[12px] border" style={{ borderColor: "var(--md-sys-color-outline-variant)" }}>
            <table className="w-full text-[13px] leading-[20px]" aria-label="Recent generation events">
              <thead>
                <tr style={{ backgroundColor: "var(--md-sys-color-surface-container)" }}>
                  {["Course", "Status", "Docs", "Score", "Tokens", "Cost", "Duration", "Channel", "Started"].map((h) => (
                    <th
                      key={h}
                      scope="col"
                      className="px-4 py-3 text-left font-medium text-[var(--md-sys-color-on-surface-variant)] whitespace-nowrap"
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {events.map((ev, idx) => {
                  const score = ev.avg_quality_score != null
                    ? (ev.avg_quality_score > 1 ? Math.round(ev.avg_quality_score) : Math.round(ev.avg_quality_score * 100))
                    : null;
                  return (
                    <tr
                      key={ev.id}
                      style={idx % 2 === 0 ? undefined : { backgroundColor: "var(--md-sys-color-surface-container-low)" }}
                      className="border-t"
                    >
                      <td className="px-4 py-3 font-medium text-[var(--md-sys-color-on-surface)] whitespace-nowrap">
                        <div>{ev.course_code ?? "—"}</div>
                        {ev.course_name && (
                          <div className="text-[11px] text-[var(--md-sys-color-on-surface-variant)] truncate max-w-[180px]">
                            {ev.course_name}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <StatusChip variant={statusToVariant(ev.status)} />
                      </td>
                      <td className="px-4 py-3 tabular-nums text-[var(--md-sys-color-on-surface)]">
                        {ev.documents_generated ?? "—"}
                      </td>
                      <td className="px-4 py-3">
                        {score != null ? <ScoreRing score={score} size={28} /> : <span className="text-[var(--md-sys-color-on-surface-variant)]">—</span>}
                      </td>
                      <td className="px-4 py-3 tabular-nums text-[var(--md-sys-color-on-surface)] whitespace-nowrap">
                        {formatTokens(ev.total_tokens)}
                      </td>
                      <td className="px-4 py-3 tabular-nums text-[var(--md-sys-color-on-surface)] whitespace-nowrap">
                        {ev.cost_myr != null ? `RM ${ev.cost_myr.toFixed(2)}` : "—"}
                      </td>
                      <td className="px-4 py-3 tabular-nums text-[var(--md-sys-color-on-surface)] whitespace-nowrap">
                        {formatDuration(ev.duration_ms)}
                      </td>
                      <td className="px-4 py-3 text-[var(--md-sys-color-on-surface-variant)] whitespace-nowrap capitalize">
                        {ev.channel ?? "—"}
                      </td>
                      <td className="px-4 py-3 text-[var(--md-sys-color-on-surface-variant)] whitespace-nowrap">
                        {ev.started_at
                          ? new Date(ev.started_at).toLocaleDateString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
                          : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <Card variant="outlined" className="p-8 flex flex-col items-center gap-3 text-center">
            <Icon name="data_table" size={48} className="text-[var(--md-sys-color-outline)]" aria-hidden />
            <p className="text-[16px] text-[var(--md-sys-color-on-surface-variant)]">No generation events yet.</p>
          </Card>
        )}
      </section>

      {/* Section D: Document Profile Overview */}
      <section aria-labelledby="profiles-heading">
        <div className="flex items-center justify-between mb-4">
          <h2 id="profiles-heading" className="text-[22px] leading-[28px] font-normal text-[var(--md-sys-color-on-surface)]">
            Document Profiles
          </h2>
          <Link
            href="/workspace/admin/profiles"
            className="inline-flex items-center gap-1.5 text-[14px] font-medium text-[var(--md-sys-color-primary)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            View all
            <Icon name="arrow_forward" size={18} aria-hidden />
          </Link>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {DOC_PROFILES.map((profile) => (
            <Card key={profile.id} variant="outlined" className="p-5 grid gap-3">
              <div className="flex items-center gap-3">
                <div
                  className="size-10 rounded-full flex items-center justify-center shrink-0"
                  style={{ backgroundColor: "var(--md-sys-color-primary-container)", color: "var(--md-sys-color-on-primary-container)" }}
                >
                  <Icon name={profile.icon} size={20} aria-hidden />
                </div>
                <p className="text-[14px] font-medium leading-[20px] text-[var(--md-sys-color-on-surface)]">
                  {profile.title}
                </p>
              </div>
              <p className="text-[13px] text-[var(--md-sys-color-on-surface-variant)] leading-[18px]">
                {profile.description}
              </p>
              <p className="text-[12px] text-[var(--md-sys-color-on-surface-variant)]">
                {profile.sections} sections
              </p>
              <Link
                href="/workspace/admin/profiles"
                className="inline-flex items-center gap-1 text-[13px] font-medium text-[var(--md-sys-color-primary)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 w-fit"
              >
                View profile
                <Icon name="arrow_forward" size={18} aria-hidden />
              </Link>
            </Card>
          ))}
        </div>
      </section>
    </div>
  );
}
// build trigger 1797076088
