"use client";

import { useRef, useState } from "react";
import { Tabs, Icon } from "@/components/m3";
import { DocumentEditor } from "./document-editor";
import { FindingsPanel } from "@/components/academic/findings-panel";
import { AiDraftPanel } from "@/components/documents/ai-draft-panel";
import { ReviewPanel, type ReviewEntry } from "@/components/documents/review-panel";
import type { ModelChoice } from "@/components/ai/model-options";
import type { Finding } from "@/lib/academic/validators";
import type { ActiveRuleset } from "@/lib/academic/active-ruleset";
import Link from "next/link";

const TABS = [
  { id: "review", label: "Review" },
  { id: "ai", label: "AI Draft" },
  { id: "history", label: "History" },
];

const dateFmt = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" });

interface EditorShellProps {
  doc: {
    id: string;
    title: string;
    doc_type: string;
    status: string;
    current_version: number;
    created_by: string | null;
    submitted_by: string | null;
    approved_version: number | null;
    course: { id: string; code: string; name: string } | null;
    template: { name: string; version: string; status: string } | null;
  };
  initialContent: unknown;
  canEdit: boolean;
  mayEdit: boolean;
  lockedReason?: string;
  canReview: boolean;
  isAuthorOrSubmitter: boolean;
  findings: Finding[] | null;
  active: ActiveRuleset;
  history: ReviewEntry[];
  versions: Array<{ version: number; created_at: string }>;
  agentName: string;
  agentId: string;
  aiModels: ModelChoice[];
  aiInitialModel: string | null;
  showAiPanel: boolean;
}

export function EditorShell({
  doc,
  initialContent,
  canEdit,
  mayEdit,
  lockedReason,
  canReview,
  isAuthorOrSubmitter,
  findings,
  active,
  history,
  versions,
  agentName,
  agentId,
  aiModels,
  aiInitialModel,
  showAiPanel,
}: EditorShellProps) {
  const [activeTab, setActiveTab] = useState("review");
  const [aiPanelWidth] = useState(380);

  // Visible tabs depend on whether AI draft panel is available
  const visibleTabs = showAiPanel ? TABS : TABS.filter((t) => t.id !== "ai");

  return (
    <div className="flex flex-col h-[calc(100dvh-var(--appshell-topbar-height,56px))] overflow-hidden">
      {/* Three-panel row */}
      <div className="flex flex-1 min-h-0">
        {/* Editor panel */}
        <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
          {/* Back link + title */}
          <div className="flex items-center gap-2 px-4 py-2 border-b border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface)]">
            <Link
              href="/workspace/documents"
              className="inline-flex items-center gap-1 text-[14px] text-[var(--md-sys-color-on-surface-variant)] hover:text-[var(--md-sys-color-on-surface)] transition-colors"
            >
              <Icon name="arrow_back" size={18} aria-hidden />
              Documents
            </Link>
            <span className="text-[var(--md-sys-color-outline-variant)] select-none">/</span>
            <span className="text-[14px] font-medium text-[var(--md-sys-color-on-surface)] truncate">{doc.title}</span>
          </div>

          {/* Editor content area */}
          <div className="flex-1 overflow-y-auto bg-[var(--md-sys-color-surface-container-lowest)]">
            <div className="max-w-4xl mx-auto p-4">
              {findings && <FindingsPanel title="Document checks" findings={findings} active={active} />}
              <DocumentEditor
                documentId={doc.id}
                version={doc.current_version}
                initialContent={initialContent}
                editable={canEdit}
                lockedReason={lockedReason}
              />
            </div>
          </div>
        </div>

        {/* Drag divider */}
        <div
          aria-hidden="true"
          className="w-1 shrink-0 bg-[var(--md-sys-color-outline-variant)]"
        />

        {/* AI panel */}
        <aside
          style={{ width: aiPanelWidth }}
          className="flex flex-col shrink-0 bg-[var(--md-sys-color-surface-container-low)] overflow-hidden hidden sm:flex"
        >
          <Tabs tabs={visibleTabs} active={activeTab} onChange={setActiveTab} />
          <div className="flex-1 overflow-y-auto p-4 grid gap-4 content-start">
            {activeTab === "review" && (
              <ReviewPanel
                documentId={doc.id}
                currentVersion={doc.current_version}
                status={doc.status}
                approvedVersion={doc.approved_version}
                canEdit={mayEdit}
                canReview={canReview}
                isAuthorOrSubmitter={isAuthorOrSubmitter}
                history={history}
              />
            )}
            {activeTab === "ai" && showAiPanel && (
              <AiDraftPanel
                documentId={doc.id}
                agentName={agentName}
                models={aiModels}
                initialModel={aiInitialModel}
              />
            )}
            {activeTab === "history" && (
              <VersionHistory versions={versions} documentId={doc.id} agentId={agentId} course={doc.course} agentName={agentName} />
            )}
          </div>
        </aside>
      </div>

      {/* Bottom bar */}
      <div className="flex items-center justify-between px-4 py-1.5 border-t border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container)] text-[12px] leading-[16px] text-[var(--md-sys-color-on-surface-variant)] shrink-0">
        <span>
          {doc.template
            ? `${doc.template.name} v${doc.template.version}${doc.template.status !== "verified" ? " (unverified)" : ""}`
            : "No template"}
        </span>
        <span>
          {doc.course ? (
            <Link
              href={`/workspace/courses/${doc.course.id}`}
              className="hover:text-[var(--md-sys-color-primary)] transition-colors"
            >
              {doc.course.code} — {doc.course.name}
            </Link>
          ) : (
            "No course linked"
          )}
        </span>
      </div>
    </div>
  );
}

function VersionHistory({
  versions,
  documentId,
  agentId,
  course,
  agentName,
}: {
  versions: Array<{ version: number; created_at: string }>;
  documentId: string;
  agentId: string;
  course: { id: string; code: string; name: string } | null;
  agentName: string;
}) {
  return (
    <div className="grid gap-4">
      {/* Chat link */}
      <div className="rounded-[12px] border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface)] p-4 grid gap-2">
        <p className="text-[14px] font-medium text-[var(--md-sys-color-on-surface)]">Discuss with {agentName}</p>
        <p className="text-[13px] text-[var(--md-sys-color-on-surface-variant)]">
          {course ? `Context: ${course.code}` : "No course context."}
        </p>
        <Link
          href={`/workspace/agents/${agentId}${course ? `?course=${course.id}` : ""}`}
          className="text-[13px] font-medium text-[var(--md-sys-color-primary)] hover:underline"
        >
          Open chat
        </Link>
      </div>

      {/* Version list */}
      <p className="text-[14px] font-medium text-[var(--md-sys-color-on-surface)]">Version history</p>
      {versions.length === 0 ? (
        <p className="text-[13px] text-[var(--md-sys-color-on-surface-variant)]">No versions yet.</p>
      ) : (
        <ul className="grid gap-1">
          {versions.map((v) => (
            <li
              key={v.version}
              className="flex items-center justify-between gap-2 py-2 border-b border-[var(--md-sys-color-outline-variant)] last:border-0"
            >
              <div className="flex items-center gap-3">
                <div className="size-2 rounded-full bg-[var(--md-sys-color-primary)] shrink-0" />
                <div>
                  <p className="text-[13px] font-medium text-[var(--md-sys-color-on-surface)]">v{v.version}</p>
                  <p className="text-[12px] text-[var(--md-sys-color-on-surface-variant)]">
                    {dateFmt.format(new Date(v.created_at))}
                  </p>
                </div>
              </div>
              <a
                href={`/api/documents/${documentId}/export?format=docx&version=${v.version}`}
                className="text-[12px] font-medium text-[var(--md-sys-color-primary)] hover:underline"
              >
                .docx
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
