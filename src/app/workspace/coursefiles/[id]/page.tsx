import "server-only";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { requireMembership } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import {
  Icon,
  Button,
  Breadcrumb,
  ScoreRing,
  ScoreBand,
  StatusChip,
  EmptyState,
} from "@/components/m3";

export const metadata: Metadata = { title: "Coursefile" };

const dateFmt = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" });

type Generation = {
  id: string;
  course_code: string | null;
  course_name: string | null;
  status: string | null;
  quality_score: number | null;
  channel: string | null;
  created_at: string;
};

type CoursefileDocument = {
  id: string;
  doc_type: string | null;
  title: string | null;
  quality_score: number | null;
  page_count: number | null;
  file_path: string | null;
  file_format: string | null;
  created_at: string;
};

type GenerationEvent = {
  id: string;
  total_tokens: number | null;
  input_tokens: number | null;
  output_tokens: number | null;
  cost_myr: number | null;
  duration_ms: number | null;
  drive_folder_url: string | null;
};

function formatDuration(ms: number | null): string {
  if (ms === null) return "—";
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

function normalizeScore(score: number | null): number | null {
  if (score === null) return null;
  return score > 1 ? Math.round(score) : Math.round(score * 100);
}

function docTypeIcon(docType: string | null): string {
  const map: Record<string, string> = {
    course_information: "info",
    course_learning_outcomes: "school",
    course_content: "menu_book",
    teaching_methodology: "psychology",
    assessment: "assignment",
    student_learning_time: "schedule",
    references: "library_books",
  };
  return map[docType ?? ""] ?? "description";
}

function statusToVariant(
  status: string | null
): "completed" | "processing" | "needs-review" | "failed" | "not-configured" {
  if (status === "completed") return "completed";
  if (status === "processing") return "processing";
  if (status === "needs_review") return "needs-review";
  if (status === "failed") return "failed";
  return "not-configured";
}

function accentColor(score: number): string {
  if (score >= 90) return "var(--md-score-excellent)";
  if (score >= 70) return "var(--md-score-good)";
  return "var(--md-score-attention)";
}

export default async function CoursefileDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const membership = await requireMembership();
  const supabase = await createClient();

  const { getTenantConfig } = await import("@/lib/tenant/config");
  const tenantConfig = await getTenantConfig(supabase, membership.institutionId);
  const isFree = !tenantConfig || tenantConfig.tier === "free";

  // Tables not yet in generated types — use `as never` casts per project pattern.
  const { data: generation } = await (
    supabase
      .from("coursefile_generations" as never)
      .select("id, course_code, course_name, status, quality_score, channel, created_at")
      .eq("institution_id" as never, membership.institutionId)
      .eq("id" as never, id)
      .single() as unknown as Promise<{ data: Generation | null; error: unknown }>
  );

  if (!generation) notFound();

  const { data: documents } = await (
    supabase
      .from("coursefile_documents" as never)
      .select("id, doc_type, title, quality_score, page_count, file_path, file_format, created_at")
      .eq("generation_id" as never, generation.id)
      .order("created_at" as never, { ascending: true }) as unknown as Promise<{
      data: CoursefileDocument[] | null;
      error: unknown;
    }>
  );

  const { data: eventRow } = await (
    supabase
      .from("generation_events" as never)
      .select(
        "id, total_tokens, input_tokens, output_tokens, cost_myr, duration_ms, drive_folder_url"
      )
      .eq("institution_id" as never, membership.institutionId)
      .eq("course_code" as never, generation.course_code ?? "")
      .order("started_at" as never, { ascending: false })
      .limit(1)
      .maybeSingle() as unknown as Promise<{ data: GenerationEvent | null; error: unknown }>
  );

  const docs = documents ?? [];
  const event: GenerationEvent | null = eventRow;

  // Recalculate the displayed score from actual document scores so it always
  // matches what is shown per-document, rather than trusting the stored aggregate.
  const docsWithScores = docs.filter((d) => d.quality_score !== null);
  const computedScore =
    docsWithScores.length > 0
      ? Math.round(
          docsWithScores.reduce((sum, d) => sum + (normalizeScore(d.quality_score) ?? 0), 0) /
            docsWithScores.length
        )
      : normalizeScore(generation.quality_score);

  const normalizedScore = computedScore;

  const docsAt90Plus = docs.filter((d) => {
    const s = normalizeScore(d.quality_score) ?? 0;
    return s >= 90;
  }).length;

  return (
    <div className="grid gap-6 p-4 sm:p-6 max-w-5xl mx-auto">
      <Breadcrumb
        items={[
          { label: "Home", href: "/workspace" },
          { label: "Coursefiles", href: "/workspace/coursefiles" },
          { label: generation.course_code ?? "Coursefile" },
        ]}
      />

      {/* Hero card */}
      <div className="rounded-[28px] bg-[var(--md-sys-color-surface-container)] p-6 grid gap-4">
        <div className="flex flex-wrap items-start gap-6">
          {normalizedScore !== null && (
            <ScoreRing
              size={128}
              score={normalizedScore}
              className="shrink-0"
            />
          )}
          <div className="grid gap-2 flex-1 min-w-0">
            <h1 className="text-[28px] leading-[36px] font-bold text-[var(--md-sys-color-on-surface)]">
              {generation.course_code ?? "—"}
            </h1>
            {generation.course_name && (
              <p className="text-[22px] leading-[28px] text-[var(--md-sys-color-on-surface-variant)]">
                {generation.course_name}
              </p>
            )}
            <div className="flex flex-wrap gap-2 items-center">
              <StatusChip variant={statusToVariant(generation.status)} />
              {normalizedScore !== null && <ScoreBand score={normalizedScore} />}
            </div>

            {/* Metadata row */}
            <dl className="flex flex-wrap gap-x-5 gap-y-1 text-[14px] leading-[20px] text-[var(--md-sys-color-on-surface-variant)]">
              <div className="flex items-center gap-1">
                <Icon name="calendar_today" size={18} aria-hidden="true" />
                <dt className="sr-only">Generated</dt>
                <dd>{dateFmt.format(new Date(generation.created_at))}</dd>
              </div>
              {event?.total_tokens != null && (
                <div className="flex items-center gap-1">
                  <Icon name="token" size={18} aria-hidden="true" />
                  <dt className="sr-only">Tokens</dt>
                  <dd className="tabular-nums">{event.total_tokens.toLocaleString()}</dd>
                </div>
              )}
              {event?.cost_myr != null && (
                <div className="flex items-center gap-1">
                  <Icon name="payments" size={18} aria-hidden="true" />
                  <dt className="sr-only">Cost</dt>
                  <dd className="tabular-nums">MYR {event.cost_myr.toFixed(4)}</dd>
                </div>
              )}
              {event?.duration_ms != null && (
                <div className="flex items-center gap-1">
                  <Icon name="timer" size={18} aria-hidden="true" />
                  <dt className="sr-only">Duration</dt>
                  <dd className="tabular-nums">{formatDuration(event.duration_ms)}</dd>
                </div>
              )}
            </dl>

            {/* Action buttons */}
            <div className="flex flex-wrap gap-2 mt-2">
              {isFree ? (
                <a
                  href="/workspace/settings/subscription"
                  className="inline-flex h-10 items-center gap-2 rounded-[20px] pl-4 pr-6 text-[14px] font-medium bg-[var(--md-sys-color-surface-variant)] text-[var(--md-sys-color-on-surface-variant)]"
                >
                  <Icon name="lock" size={18} />
                  Upgrade to Download All
                </a>
              ) : event?.drive_folder_url ? (
                <Button variant="filled" icon="download" href={event.drive_folder_url}>
                  Download All
                </Button>
              ) : (
                <Button variant="filled" icon="download" disabled>
                  Download All
                </Button>
              )}
              {!isFree && event?.drive_folder_url && (
                <a
                  href={event.drive_folder_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-10 items-center gap-2 rounded-[20px] pl-4 pr-6 text-[14px] font-medium bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)]"
                >
                  <Icon name="open_in_new" size={18} />
                  View in Drive
                </a>
              )}
              <Button variant="outlined" icon="refresh" href="/workspace/upload">
                Re-generate All
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* Documents section */}
      <div className="flex items-center justify-between">
        <h2 className="text-[22px] leading-[28px] font-normal text-[var(--md-sys-color-on-surface)]">
          Documents
        </h2>
        <span className="text-[14px] leading-[20px] text-[var(--md-sys-color-on-surface-variant)]">
          {docsAt90Plus} of {docs.length} at 90+
        </span>
      </div>

      {docs.length === 0 ? (
        <EmptyState
          icon="description"
          title="No documents yet"
          description="Documents will appear here once generation completes."
        />
      ) : (
        <div className="flex flex-wrap gap-3">
          {docs.map((doc) => {
            const docScore = normalizeScore(doc.quality_score);
            const accent = docScore !== null ? accentColor(docScore) : "var(--md-sys-color-outline-variant)";
            return (
              <div
                key={doc.id}
                className="basis-[400px] flex-1 min-w-[280px] flex flex-col gap-4 rounded-[12px] bg-[var(--md-sys-color-surface-container)] p-4 border-l-4"
                style={{ borderLeftColor: accent }}
              >
                {/* Top row */}
                <div className="flex items-start gap-3">
                  <div
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full"
                    style={{
                      backgroundColor: "var(--md-sys-color-primary-container)",
                      color: "var(--md-sys-color-on-primary-container)",
                    }}
                  >
                    <Icon name={docTypeIcon(doc.doc_type)} size={20} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-[16px] leading-[24px] font-medium text-[var(--md-sys-color-on-surface)] line-clamp-2">
                      {doc.title ?? doc.doc_type ?? "Document"}
                    </p>
                    {doc.page_count != null && (
                      <p className="text-[12px] leading-[16px] text-[var(--md-sys-color-on-surface-variant)]">
                        {doc.page_count} {doc.page_count === 1 ? "page" : "pages"}
                      </p>
                    )}
                  </div>
                  {docScore !== null && <ScoreBand score={docScore} className="shrink-0" />}
                </div>

                {/* Score bar */}
                {docScore !== null && (
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center justify-between text-[12px] leading-[16px] text-[var(--md-sys-color-on-surface-variant)]">
                      <span>Quality score</span>
                      <span className="font-medium" style={{ color: accent }}>
                        {docScore}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-[var(--md-sys-color-outline-variant)] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-[width] duration-300"
                        style={{ width: `${docScore}%`, backgroundColor: accent }}
                        role="progressbar"
                        aria-valuenow={docScore}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-label={`Quality score: ${docScore} out of 100`}
                      />
                    </div>
                  </div>
                )}

                {/* Actions */}
                <div className="flex items-center gap-2 flex-wrap">
                  {doc.file_path && (
                    isFree ? (
                      <a
                        href="/workspace/settings/subscription"
                        className="inline-flex h-8 items-center gap-2 rounded-[20px] px-4 text-[12px] font-medium bg-[var(--md-sys-color-surface-variant)] text-[var(--md-sys-color-on-surface-variant)]"
                      >
                        <Icon name="lock" size={18} />
                        Upgrade to download
                      </a>
                    ) : (
                      <>
                        <a
                          href={`/api/coursefiles/download?path=${encodeURIComponent(doc.file_path)}`}
                          className="inline-flex h-8 items-center gap-2 rounded-[20px] px-4 text-[12px] font-medium bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)]"
                        >
                          <Icon name="download" size={18} />
                          DOCX
                        </a>
                        <a
                          href={`/api/coursefiles/download?path=${encodeURIComponent(doc.file_path)}&format=pdf`}
                          className="inline-flex h-8 items-center gap-2 rounded-[20px] px-4 text-[12px] font-medium text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-color-surface-variant)]"
                        >
                          <Icon name="picture_as_pdf" size={18} />
                          PDF
                        </a>
                      </>
                    )
                  )}
                  {doc.file_path && (
                    isFree ? (
                      <a
                        href="/workspace/settings/subscription"
                        className="inline-flex h-8 items-center gap-2 rounded-[20px] px-4 text-[12px] font-medium bg-[var(--md-sys-color-surface-variant)] text-[var(--md-sys-color-on-surface-variant)]"
                      >
                        <Icon name="lock" size={18} />
                        Upgrade to edit
                      </a>
                    ) : (
                      <form action={`/api/coursefiles/edit?path=${encodeURIComponent(doc.file_path)}`} method="POST" className="inline">
                        <button
                          type="submit"
                          className="inline-flex h-8 items-center gap-2 rounded-[20px] px-4 text-[12px] font-medium text-[var(--md-sys-color-primary)] cursor-pointer hover:bg-[var(--md-sys-color-surface-variant)]"
                        >
                          <Icon name="edit" size={18} />
                          Edit
                        </button>
                      </form>
                    )
                  )}
                  {event?.drive_folder_url && (
                    <a
                      href={event.drive_folder_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-8 items-center gap-2 rounded-[20px] px-4 text-[12px] font-medium text-[var(--md-sys-color-primary)]"
                    >
                      <Icon name="open_in_new" size={18} />
                      View in Drive
                    </a>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
