"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { SideSheet, TextField, Button } from "@/components/m3";
import { createDocument } from "@/lib/actions/documents";
import { DOCUMENT_TYPES } from "@/lib/documents/types";
import type { FormState } from "@/lib/actions/auth";

const selectClass =
  "h-14 w-full rounded-sm border border-[var(--md-sys-color-outline)] bg-transparent px-4 text-[16px] leading-[24px] text-[var(--md-sys-color-on-surface)] focus:outline-2 focus:outline-[var(--md-sys-color-primary)] focus:outline-offset-[-1px]";

interface DocumentsNewSheetProps {
  open: boolean;
  onClose: () => void;
  templates: Array<{ id: string; docType: string; label: string }>;
  courses: Array<{ id: string; label: string }>;
}

export function DocumentsNewSheet({ open, onClose, templates, courses }: DocumentsNewSheetProps) {
  const [state, formAction, isPending] = useActionState<FormState, FormData>(createDocument, {});

  useEffect(() => {
    if (state.message) onClose();
  }, [state.message, onClose]);

  const [templateId, setTemplateId] = useState("");
  const [docType, setDocType] = useState(DOCUMENT_TYPES[0]?.id ?? "table4");
  const chosen = templates.find((t) => t.id === templateId);

  return (
    <SideSheet open={open} onClose={onClose} title="New document">
      <form action={formAction} className="flex flex-col h-full -mx-6">
        <div className="grid gap-4 px-6 py-4 flex-1 overflow-y-auto">
          <TextField label="Title" name="title" required />

          {/* Template */}
          <div className="grid gap-1.5">
            <label
              className="text-[12px] leading-[16px] font-medium tracking-[0.5px] text-[var(--md-sys-color-on-surface-variant)]"
              htmlFor="new-doc-template"
            >
              Template
            </label>
            <select
              id="new-doc-template"
              name="templateId"
              value={templateId}
              onChange={(e) => {
                setTemplateId(e.target.value);
                const t = templates.find((x) => x.id === e.target.value);
                if (t) setDocType(t.docType);
              }}
              className={selectClass}
            >
              <option value="">Blank document</option>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>

          {/* Document type */}
          <div className="grid gap-1.5">
            <label
              className="text-[12px] leading-[16px] font-medium tracking-[0.5px] text-[var(--md-sys-color-on-surface-variant)]"
              htmlFor="new-doc-type"
            >
              Document type
            </label>
            <select
              id="new-doc-type"
              name="docType"
              required
              value={docType}
              onChange={(e) => setDocType(e.target.value)}
              disabled={Boolean(chosen)}
              className={selectClass}
            >
              {DOCUMENT_TYPES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
            {chosen && <input type="hidden" name="docType" value={docType} />}
          </div>

          {/* Course */}
          <div className="grid gap-1.5">
            <label
              className="text-[12px] leading-[16px] font-medium tracking-[0.5px] text-[var(--md-sys-color-on-surface-variant)]"
              htmlFor="new-doc-course"
            >
              Course (optional)
            </label>
            <select id="new-doc-course" name="courseId" defaultValue="" className={selectClass}>
              <option value="">No course</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
            <p className="text-[12px] leading-[16px] text-[var(--md-sys-color-on-surface-variant)]">
              Linking a course enables CLO checks and course-aware AI drafting.
            </p>
          </div>

          {state.error && (
            <p role="alert" className="text-[14px] text-[var(--md-sys-color-error)]">
              {state.error}
            </p>
          )}
        </div>

        {/* Footer — shrink-0 keeps it visible on mobile */}
        <footer className="flex shrink-0 justify-end gap-3 border-t border-[var(--md-sys-color-outline-variant)] px-6 py-4">
          <Button variant="text" onClick={onClose} type="button">
            Cancel
          </Button>
          <Button variant="filled" type="submit" disabled={isPending}>
            {isPending ? "Creating…" : "Create"}
          </Button>
        </footer>
      </form>
    </SideSheet>
  );
}
