"use client";

import { useEffect, useState } from "react";
import { Stepper, ScoreRing, ScoreBand, Icon, Button } from "@/components/m3";
import { createClient } from "@/lib/supabase/client";

const DOC_TYPES = [
  "course_outline",
  "assessment_plan",
  "rubric",
  "module_guide",
  "clo_plo_mapping",
  "quality_report",
  "lecturer_notes",
] as const;

type DocType = (typeof DOC_TYPES)[number];
type DocStatus = "waiting" | "generating" | "completed" | "error";

interface DocRow {
  docType: DocType;
  status: DocStatus;
  score: number | null;
}

interface Generation {
  id: string;
  course_code: string | null;
  course_name: string | null;
  status: string | null;
  quality_score: number | null;
}

interface UploadGenerateProps {
  generationId: string;
  initialGeneration: Generation;
}

function docTypeLabel(docType: DocType): string {
  const labels: Record<DocType, string> = {
    course_outline: "Course Outline",
    assessment_plan: "Assessment Plan",
    rubric: "Rubric",
    module_guide: "Module Guide",
    clo_plo_mapping: "CLO–PLO Mapping",
    quality_report: "Quality Report",
    lecturer_notes: "Lecturer Notes",
  };
  return labels[docType] ?? docType;
}

function docTypeIcon(docType: DocType): string {
  const icons: Record<DocType, string> = {
    course_outline: "menu_book",
    assessment_plan: "assignment",
    rubric: "grading",
    module_guide: "description",
    clo_plo_mapping: "account_tree",
    quality_report: "analytics",
    lecturer_notes: "edit_note",
  };
  return icons[docType] ?? "description";
}

function statusLabel(status: DocStatus): string {
  if (status === "waiting") return "Waiting";
  if (status === "generating") return "Generating…";
  if (status === "completed") return "Completed";
  return "Error";
}

function normalizeScore(score: number | null): number | null {
  if (score === null) return null;
  return score > 1 ? Math.round(score) : Math.round(score * 100);
}

export function UploadGenerate({ generationId, initialGeneration }: UploadGenerateProps) {
  const [rows, setRows] = useState<DocRow[]>(
    DOC_TYPES.map((docType) => ({ docType, status: "waiting", score: null })),
  );
  const [messages, setMessages] = useState<string[]>(["Generation started…"]);
  const [overallScore, setOverallScore] = useState<number | null>(
    normalizeScore(initialGeneration.quality_score),
  );
  const [isComplete, setIsComplete] = useState(
    initialGeneration.status === "completed",
  );

  useEffect(() => {
    const supabase = createClient();

    // Subscribe to document updates
    const channel = supabase
      .channel(`generation-${generationId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "coursefile_documents",
          filter: `generation_id=eq.${generationId}`,
        },
        (payload) => {
          const record = payload.new as {
            doc_type?: string;
            status?: string;
            quality_score?: number | null;
          };
          if (!record.doc_type) return;

          const docType = record.doc_type as DocType;
          const status = (record.status ?? "waiting") as DocStatus;
          const score = normalizeScore(record.quality_score ?? null);

          setRows((prev) =>
            prev.map((r) => (r.docType === docType ? { ...r, status, score } : r)),
          );

          if (status === "completed") {
            setMessages((prev) => [
              ...prev,
              `${docTypeLabel(docType)} completed${score !== null ? ` — score: ${score}` : ""}`,
            ]);
          } else if (status === "generating") {
            setMessages((prev) => [...prev, `Generating ${docTypeLabel(docType)}…`]);
          }
        },
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "coursefile_generations",
          filter: `id=eq.${generationId}`,
        },
        (payload) => {
          const record = payload.new as {
            status?: string;
            quality_score?: number | null;
          };
          if (record.status === "completed") {
            setIsComplete(true);
            setOverallScore(normalizeScore(record.quality_score ?? null));
            setMessages((prev) => [...prev, "All documents generated successfully."]);
          }
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [generationId]);

  const completedCount = rows.filter((r) => r.status === "completed").length;

  return (
    <div className="max-w-2xl mx-auto grid gap-6 p-4 sm:p-6">
      <Stepper
        steps={["Upload", "Review", "Generate"]}
        current={2}
      />

      {isComplete && overallScore !== null ? (
        /* Completion state */
        <div className="grid gap-4 items-center justify-center text-center py-8">
          <div className="flex justify-center">
            <ScoreRing size={128} score={overallScore} />
          </div>
          <p className="text-[32px] leading-[40px] font-normal text-[var(--md-sys-color-on-surface)]">
            Coursefile generated
          </p>
          <p className="text-[16px] text-[var(--md-sys-color-on-surface-variant)]">
            {completedCount} of {DOC_TYPES.length} documents completed
          </p>
          <div className="flex gap-3 justify-center flex-wrap">
            <Button variant="filled" href={`/workspace/coursefiles/${generationId}`}>
              View Coursefile
            </Button>
            <Button variant="outlined" icon="download" href={`/workspace/coursefiles/${generationId}`}>
              View Documents
            </Button>
          </div>
        </div>
      ) : (
        <>
          {/* Document progress rows */}
          <div className="rounded-[12px] border border-[var(--md-sys-color-outline-variant)] overflow-hidden">
            {rows.map((row) => (
              <div
                key={row.docType}
                className="flex items-center gap-4 py-3 px-4 border-b border-[var(--md-sys-color-outline-variant)] last:border-0"
              >
                <div className="size-10 rounded-full bg-[var(--md-sys-color-primary-container)] flex items-center justify-center shrink-0">
                  <Icon
                    name={docTypeIcon(row.docType)}
                    size={20}
                    className="text-[var(--md-sys-color-on-primary-container)]"
                    aria-hidden
                  />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-[14px] leading-[20px] font-medium text-[var(--md-sys-color-on-surface)]">
                    {docTypeLabel(row.docType)}
                  </p>
                  <p className="text-[12px] leading-[16px] text-[var(--md-sys-color-on-surface-variant)]">
                    {statusLabel(row.status)}
                  </p>
                </div>
                <div className="shrink-0">
                  {row.status === "generating" && (
                    <div
                      className="size-6 rounded-full border-2 border-[var(--md-sys-color-primary)] border-t-transparent animate-spin"
                      aria-label="Generating"
                    />
                  )}
                  {row.status === "completed" && row.score !== null && (
                    <ScoreBand score={row.score} />
                  )}
                  {row.status === "completed" && row.score === null && (
                    <Icon
                      name="check_circle"
                      size={20}
                      className="text-[var(--md-sys-color-primary)]"
                      aria-hidden
                    />
                  )}
                  {row.status === "waiting" && (
                    <span className="text-[12px] text-[var(--md-sys-color-on-surface-variant)]">
                      Waiting
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Pipeline messages */}
          <div className="font-mono text-[12px] leading-[18px] text-[var(--md-sys-color-on-surface-variant)] bg-[var(--md-sys-color-surface-container)] rounded-[12px] p-4 h-28 overflow-y-auto">
            {messages.map((m, i) => (
              <p key={i}>{m}</p>
            ))}
          </div>

          <p className="text-[14px] text-center text-[var(--md-sys-color-on-surface-variant)]">
            Generation in progress — this takes 3–5 minutes. You can close this tab and return later.
          </p>
        </>
      )}
    </div>
  );
}
