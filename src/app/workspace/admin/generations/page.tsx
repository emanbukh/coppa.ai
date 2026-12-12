import "server-only";

import type { Metadata } from "next";
import Link from "next/link";
import { requireMembership } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { Card } from "@/components/m3/card";
import { Icon } from "@/components/m3/icon";
import { ScoreRing } from "@/components/m3/score-ring";
import { StatusChip } from "@/components/m3/status-chip";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Generation History" };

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

interface CoursefileDocument {
  doc_type: string;
  title: string | null;
  quality_score: number | null;
  file_path: string | null;
  file_format: string | null;
  created_at: string;
}

function formatTokens(n: number | null): string {
  if (n == null) return "—";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${Math.round(n / 1_000).toLocaleString()}K`;
  return n.toLocaleString();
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

export default async function GenerationsPage() {
  const membership = await requireMembership();
  const supabase = await createClient();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;

  const { data: events } = await db
    .from("generation_events")
    .select("id, course_code, course_name, status, documents_generated, avg_quality_score, total_tokens, cost_myr, duration_ms, channel, model, started_at, completed_at")
    .eq("institution_id", membership.institutionId)
    .order("started_at", { ascending: false })
    .limit(100) as { data: GenerationEvent[] | null };

  // Load per-document breakdown for completed events
  const completedIds = (events ?? [])
    .filter((e) => e.status === "completed")
    .map((e) => e.id);

  const docsByEvent: Record<string, CoursefileDocument[]> = {};
  if (completedIds.length > 0) {
    const { data: allDocs } = await db
      .from("coursefile_documents")
      .select("generation_id, doc_type, title, quality_score, file_path, file_format, created_at")
      .in("generation_id", completedIds)
      .order("created_at") as { data: Array<CoursefileDocument & { generation_id: string }> | null };
    if (allDocs) {
      for (const doc of allDocs) {
        const gid = (doc as CoursefileDocument & { generation_id: string }).generation_id;
        if (!docsByEvent[gid]) docsByEvent[gid] = [];
        docsByEvent[gid]!.push(doc);
      }
    }
  }

  return (
    <div className="grid gap-6 max-w-6xl">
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
            Generation History
          </h1>
          <p className="text-[16px] leading-[24px] text-[var(--md-sys-color-on-surface-variant)]">
            All generation events for {membership.institutionName}.
          </p>
        </div>
      </div>

      {events && events.length > 0 ? (
        <div className="grid gap-4">
          {events.map((ev) => {
            const score = ev.avg_quality_score != null
              ? (ev.avg_quality_score > 1 ? Math.round(ev.avg_quality_score) : Math.round(ev.avg_quality_score * 100))
              : null;
            const docs = docsByEvent[ev.id] ?? [];

            return (
              <Card key={ev.id} variant="outlined" className="overflow-hidden">
                {/* Event header row */}
                <div className="p-4 grid gap-2 sm:flex sm:items-start sm:justify-between sm:gap-4">
                  <div className="grid gap-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[16px] font-medium text-[var(--md-sys-color-on-surface)]">
                        {ev.course_code ?? "Unknown"}
                      </span>
                      <StatusChip variant={statusToVariant(ev.status)} />
                    </div>
                    {ev.course_name && (
                      <p className="text-[14px] text-[var(--md-sys-color-on-surface-variant)] truncate">
                        {ev.course_name}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-4 shrink-0">
                    {score != null && <ScoreRing score={score} size={40} />}
                    <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-[13px]">
                      <div>
                        <dt className="text-[var(--md-sys-color-on-surface-variant)]">Docs</dt>
                        <dd className="tabular-nums font-medium text-[var(--md-sys-color-on-surface)]">{ev.documents_generated ?? "—"}</dd>
                      </div>
                      <div>
                        <dt className="text-[var(--md-sys-color-on-surface-variant)]">Duration</dt>
                        <dd className="tabular-nums font-medium text-[var(--md-sys-color-on-surface)]">{formatDuration(ev.duration_ms)}</dd>
                      </div>
                      <div>
                        <dt className="text-[var(--md-sys-color-on-surface-variant)]">Tokens</dt>
                        <dd className="tabular-nums font-medium text-[var(--md-sys-color-on-surface)]">{formatTokens(ev.total_tokens)}</dd>
                      </div>
                      <div>
                        <dt className="text-[var(--md-sys-color-on-surface-variant)]">Cost</dt>
                        <dd className="tabular-nums font-medium text-[var(--md-sys-color-on-surface)]">
                          {ev.cost_myr != null ? `RM ${ev.cost_myr.toFixed(2)}` : "—"}
                        </dd>
                      </div>
                    </dl>
                  </div>
                </div>

                {/* Metadata row */}
                <div
                  className="px-4 py-2 flex flex-wrap gap-4 text-[12px] text-[var(--md-sys-color-on-surface-variant)] border-t"
                  style={{ borderColor: "var(--md-sys-color-outline-variant)", backgroundColor: "var(--md-sys-color-surface-container-low)" }}
                >
                  <span className="flex items-center gap-1">
                    <Icon name="device_hub" size={18} aria-hidden />
                    {ev.channel ? ev.channel.charAt(0).toUpperCase() + ev.channel.slice(1) : "—"}
                  </span>
                  {ev.model && (
                    <span className="flex items-center gap-1">
                      <Icon name="memory" size={18} aria-hidden />
                      {ev.model}
                    </span>
                  )}
                  <span className="flex items-center gap-1">
                    <Icon name="schedule" size={18} aria-hidden />
                    {ev.started_at
                      ? new Date(ev.started_at).toLocaleString(undefined, {
                          year: "numeric", month: "short", day: "numeric",
                          hour: "2-digit", minute: "2-digit",
                        })
                      : "—"}
                  </span>
                  {ev.completed_at && (
                    <span className="flex items-center gap-1">
                      <Icon name="check_circle" size={18} aria-hidden />
                      Completed{" "}
                      {new Date(ev.completed_at).toLocaleString(undefined, {
                        year: "numeric", month: "short", day: "numeric",
                        hour: "2-digit", minute: "2-digit",
                      })}
                    </span>
                  )}
                  <span className="ml-auto font-mono text-[11px] opacity-60">{ev.id}</span>
                </div>

                {/* Per-document breakdown */}
                {docs.length > 0 && (
                  <div className="border-t" style={{ borderColor: "var(--md-sys-color-outline-variant)" }}>
                    <table className="w-full text-[12px] leading-[18px]" aria-label={`Documents for generation ${ev.course_code ?? ev.id}`}>
                      <thead>
                        <tr style={{ backgroundColor: "var(--md-sys-color-surface-container)" }}>
                          <th scope="col" className="px-4 py-2 text-left font-medium text-[var(--md-sys-color-on-surface-variant)]">Document</th>
                          <th scope="col" className="px-4 py-2 text-left font-medium text-[var(--md-sys-color-on-surface-variant)]">Type</th>
                          <th scope="col" className="px-4 py-2 text-left font-medium text-[var(--md-sys-color-on-surface-variant)]">Score</th>
                          <th scope="col" className="px-4 py-2 text-left font-medium text-[var(--md-sys-color-on-surface-variant)]">Format</th>
                          <th scope="col" className="px-4 py-2 text-left font-medium text-[var(--md-sys-color-on-surface-variant)]">Created</th>
                        </tr>
                      </thead>
                      <tbody>
                        {docs.map((doc, idx) => {
                          const docScore = doc.quality_score != null
                            ? (doc.quality_score > 1 ? Math.round(doc.quality_score) : Math.round(doc.quality_score * 100))
                            : null;
                          return (
                            <tr
                              key={idx}
                              className="border-t"
                              style={{ borderColor: "var(--md-sys-color-outline-variant)" }}
                            >
                              <td className="px-4 py-2 text-[var(--md-sys-color-on-surface)] truncate max-w-[200px]">
                                {doc.title ?? "—"}
                              </td>
                              <td className="px-4 py-2 text-[var(--md-sys-color-on-surface-variant)]">
                                {doc.doc_type}
                              </td>
                              <td className="px-4 py-2">
                                {docScore != null
                                  ? <ScoreRing score={docScore} size={28} />
                                  : <span className="text-[var(--md-sys-color-on-surface-variant)]">—</span>}
                              </td>
                              <td className="px-4 py-2 uppercase text-[var(--md-sys-color-on-surface-variant)]">
                                {doc.file_format ?? "—"}
                              </td>
                              <td className="px-4 py-2 text-[var(--md-sys-color-on-surface-variant)] whitespace-nowrap">
                                {new Date(doc.created_at).toLocaleDateString(undefined, { day: "numeric", month: "short" })}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      ) : (
        <Card variant="outlined" className="p-12 flex flex-col items-center gap-4 text-center">
          <Icon name="data_table" size={48} className="text-[var(--md-sys-color-outline)]" aria-hidden />
          <div>
            <p className="text-[18px] font-medium text-[var(--md-sys-color-on-surface)]">No generations yet</p>
            <p className="text-[14px] text-[var(--md-sys-color-on-surface-variant)] mt-1">
              Upload a coursefile to trigger the first generation.
            </p>
          </div>
          <Link
            href="/workspace/upload"
            className="inline-flex h-10 items-center gap-2 rounded-full px-6 text-[14px] font-medium focus-visible:outline-2 focus-visible:outline-offset-2"
            style={{ backgroundColor: "var(--md-sys-color-primary)", color: "var(--md-sys-color-on-primary)" }}
          >
            <Icon name="upload" size={18} aria-hidden />
            Upload coursefile
          </Link>
        </Card>
      )}
    </div>
  );
}
