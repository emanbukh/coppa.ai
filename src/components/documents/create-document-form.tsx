"use client";
import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createDocument } from "@/lib/actions/documents";
import type { FormState } from "@/lib/actions/auth";
import { DOCUMENT_TYPES } from "@/lib/documents/types";
import { useHydrated } from "@/lib/use-hydrated";

export interface TemplateOption {
  id: string;
  docType: string;
  label: string;
}
export interface CourseOption {
  id: string;
  label: string;
}

const selectClass = "h-8 w-full rounded-lg border bg-background px-2 text-sm";

export function CreateDocumentForm({ templates, courses }: { templates: TemplateOption[]; courses: CourseOption[] }) {
  const [state, action, pending] = useActionState<FormState, FormData>(createDocument, {});
  const hydrated = useHydrated();
  const [templateId, setTemplateId] = useState("");
  const [docType, setDocType] = useState(DOCUMENT_TYPES[0]!.id);
  const chosen = templates.find((t) => t.id === templateId);

  return (
    <form action={action} aria-label="New document" className="grid gap-4 sm:grid-cols-2">
      <div className="grid gap-2 sm:col-span-2">
        <Label htmlFor="title">Title</Label>
        <Input id="title" name="title" required maxLength={300} placeholder="e.g. BIT2023 Data Structures — Assessment plan" />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="templateId">Template</Label>
        <select
          id="templateId"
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
            <option key={t.id} value={t.id}>{t.label}</option>
          ))}
        </select>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="docType">Document type</Label>
        <select
          id="docType"
          name="docType"
          required
          value={docType}
          onChange={(e) => setDocType(e.target.value)}
          disabled={Boolean(chosen)}
          className={selectClass}
        >
          {DOCUMENT_TYPES.map((t) => (
            <option key={t.id} value={t.id}>{t.label}</option>
          ))}
        </select>
        {chosen && <input type="hidden" name="docType" value={docType} />}
      </div>
      <div className="grid gap-2">
        <Label htmlFor="courseId">Course (optional)</Label>
        <select id="courseId" name="courseId" defaultValue="" className={selectClass}>
          <option value="">No course</option>
          {courses.map((c) => (
            <option key={c.id} value={c.id}>{c.label}</option>
          ))}
        </select>
        <p className="text-xs text-muted-foreground">Linking a course enables CLO checks and course-aware AI drafting.</p>
      </div>
      <div className="flex items-end">
        <Button type="submit" disabled={pending || !hydrated}>
          {pending ? "Creating…" : "Create document"}
        </Button>
      </div>
      {state.error && (
        <p role="alert" className="text-sm text-destructive sm:col-span-2">
          {state.error}
        </p>
      )}
    </form>
  );
}
