"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/m3/icon";
import { ScoreRing } from "@/components/m3/score-ring";

interface GenerationEvent {
  id: string;
  course_code: string | null;
  course_name: string | null;
  status: string;
  documents_generated: number;
  avg_quality_score: number | null;
  duration_ms: number | null;
  started_at: string;
  completed_at: string | null;
  channel: string | null;
}

interface StatusResponse {
  active: boolean;
  event: GenerationEvent | null;
}

function elapsed(startedAt: string): string {
  const ms = Date.now() - new Date(startedAt).getTime();
  const mins = Math.floor(ms / 60000);
  const secs = Math.floor((ms % 60000) / 1000);
  return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
}

function statusLabel(status: string): string {
  switch (status) {
    case "started": return "Starting...";
    case "extracting": return "Extracting course data...";
    case "searching": return "Searching references...";
    case "generating": return "Generating documents...";
    case "completed": return "Complete";
    case "failed": return "Failed";
    default: return status;
  }
}

export function GenerationStatus() {
  const [data, setData] = useState<StatusResponse | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let mounted = true;
    async function poll() {
      try {
        const res = await fetch("/api/generate/status");
        if (res.ok && mounted) {
          setData(await res.json());
        }
      } catch { /* ignore */ }
    }
    poll();
    // Poll every 5s while active, every 30s otherwise
    const interval = setInterval(() => {
      poll();
      setTick((t) => t + 1);
    }, data?.active ? 5000 : 30000);
    return () => { mounted = false; clearInterval(interval); };
  }, [data?.active, tick]);

  if (!data?.event) return null;

  const e = data.event;

  if (data.active) {
    return (
      <div
        className="rounded-[16px] border-2 border-[var(--md-sys-color-primary)] p-4"
        style={{ background: "var(--md-sys-color-primary-container)" }}
      >
        <div className="flex items-center gap-3">
          <div className="relative">
            <Icon name="hourglass_top" size={24} className="text-[var(--md-sys-color-primary)] animate-pulse" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-[14px] font-semibold text-[var(--md-sys-color-on-primary-container)]">
              {statusLabel(e.status)}
            </p>
            <p className="text-[12px] text-[var(--md-sys-color-on-primary-container)]/70">
              {e.course_code} — {e.course_name} · {elapsed(e.started_at)} elapsed
              {e.documents_generated > 0 && ` · ${e.documents_generated}/7 docs`}
            </p>
          </div>
          <div className="text-[12px] text-[var(--md-sys-color-on-primary-container)]/60">
            via {e.channel ?? "web"}
          </div>
        </div>
        <div className="mt-3 h-1.5 rounded-full bg-[var(--md-sys-color-on-primary-container)]/10 overflow-hidden">
          <div
            className="h-full rounded-full bg-[var(--md-sys-color-primary)] transition-[width] duration-500"
            style={{ width: `${Math.max(5, (e.documents_generated / 7) * 100)}%` }}
          />
        </div>
      </div>
    );
  }

  // Most recent completed/failed
  if (e.status === "completed") {
    return (
      <Link
        href={`/workspace/coursefiles`}
        className="flex items-center gap-3 rounded-[16px] border border-[var(--md-sys-color-outline-variant)] p-4 hover:bg-[var(--md-sys-color-surface-variant)] transition-colors"
      >
        <ScoreRing score={e.avg_quality_score ?? 0} size={40} />
        <div className="flex-1 min-w-0">
          <p className="text-[14px] font-medium text-[var(--md-sys-color-on-surface)]">
            {e.course_code} — Generation complete
          </p>
          <p className="text-[12px] text-[var(--md-sys-color-on-surface-variant)]">
            {e.documents_generated} docs · avg {e.avg_quality_score}/100 · {e.duration_ms ? `${Math.round(e.duration_ms / 60000)}m` : ""}
          </p>
        </div>
        <Icon name="arrow_forward" size={20} className="text-[var(--md-sys-color-on-surface-variant)]" />
      </Link>
    );
  }

  if (e.status === "failed") {
    return (
      <div className="flex items-center gap-3 rounded-[16px] border border-[var(--md-sys-color-error)] p-4">
        <Icon name="error" size={24} className="text-[var(--md-sys-color-error)]" />
        <div className="flex-1">
          <p className="text-[14px] font-medium text-[var(--md-sys-color-on-surface)]">
            {e.course_code} — Generation failed
          </p>
          <p className="text-[12px] text-[var(--md-sys-color-on-surface-variant)]">
            Try uploading again
          </p>
        </div>
      </div>
    );
  }

  return null;
}
