"use client";
import { ModelOptions, type ModelChoice } from "@/components/ai/model-options";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/m3/icon";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { saveDocumentVersion } from "@/lib/actions/documents";
import { tiptapToBlocks, type PmNode } from "@/lib/export/model";

interface DraftResponse {
  agent: string;
  baseVersion: number;
  content: PmNode;
  toVerify: string[];
}

/** Ask the document's specialist agent for a structured draft, preview it, then apply as a new version. */
export function AiDraftPanel({
  documentId,
  agentName,
  models = [],
  initialModel = null,
}: {
  documentId: string;
  agentName: string;
  models?: ModelChoice[];
  initialModel?: string | null;
}) {
  const router = useRouter();
  const [instructions, setInstructions] = useState("");
  const [model, setModel] = useState<string | null>(initialModel ?? models[0]?.id ?? null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<DraftResponse | null>(null);
  const [applying, startApply] = useTransition();

  async function generate() {
    setLoading(true);
    setError(null);
    setDraft(null);
    try {
      const res = await fetch(`/api/documents/${documentId}/draft`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ instructions: instructions.trim() || undefined, model: model ?? undefined }),
      });
      const body = (await res.json()) as DraftResponse & { error?: { message: string } };
      if (!res.ok) setError(body.error?.message ?? `Request failed (${res.status})`);
      else setDraft(body);
    } catch {
      setError("Connection lost. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  function apply() {
    if (!draft) return;
    startApply(async () => {
      const result = await saveDocumentVersion({
        documentId,
        baseVersion: draft.baseVersion,
        content: draft.content as { type: "doc"; content?: unknown[] },
      });
      if (result.ok) {
        setDraft(null);
        router.refresh();
      } else {
        setError(result.error);
      }
    });
  }

  const blocks = draft ? tiptapToBlocks(draft.content) : [];

  return (
    <section aria-labelledby="ai-draft-heading" className="grid gap-3 rounded-xl border bg-card p-4">
      <h2 id="ai-draft-heading" className="flex items-center gap-2 font-medium">
        <Icon name="auto_awesome" size={18} className="text-primary" aria-hidden /> Draft with {agentName}
      </h2>
      <div className="grid gap-1.5">
        <Label htmlFor="draft-instructions">Instructions (optional)</Label>
        <Textarea
          id="draft-instructions"
          value={instructions}
          onChange={(e) => setInstructions(e.target.value)}
          maxLength={4000}
          placeholder="e.g. Three coursework tasks and a final exam; emphasise practical work."
          className="min-h-20 text-sm"
        />
      </div>
      {models.length > 0 && (
        <div className="grid gap-1.5">
          <Label htmlFor="draft-model">Model</Label>
          <select id="draft-model" value={model ?? ""} onChange={(e) => setModel(e.target.value)} className="h-8 rounded-lg border bg-background px-2 text-sm">
            <ModelOptions models={models} />
          </select>
        </div>
      )}
      <Button type="button" onClick={generate} disabled={loading}>
        {loading ? "Drafting… (this can take a minute)" : "Generate draft"}
      </Button>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {draft && (
        <div className="grid gap-3" role="region" aria-label="Draft preview">
          <p className="text-xs text-muted-foreground">
            Preview from {draft.agent}. Applying saves it as a new version; earlier versions stay in history.
          </p>
          <div className="max-h-80 overflow-y-auto rounded-lg border bg-background p-3 text-sm">
            {blocks.map((b, i) =>
              b.type === "heading" ? (
                <p key={i} className="mt-2 font-semibold">{b.text}</p>
              ) : b.type === "paragraph" ? (
                <p key={i}>{b.text}</p>
              ) : b.type === "bulletList" ? (
                <ul key={i} className="list-disc pl-5">{b.items.map((it, j) => <li key={j}>{it}</li>)}</ul>
              ) : (
                <p key={i} className="text-xs text-muted-foreground">Table: {b.header.join(" | ")} ({b.rows.length} rows)</p>
              ),
            )}
          </div>
          {draft.toVerify.length > 0 && (
            <p className="text-xs text-amber-700 dark:text-amber-400">{draft.toVerify.length} item(s) marked [TO VERIFY].</p>
          )}
          <div className="flex gap-2">
            <Button type="button" onClick={apply} disabled={applying}>{applying ? "Applying…" : "Apply as new version"}</Button>
            <Button type="button" variant="ghost" onClick={() => setDraft(null)}>Discard</Button>
          </div>
        </div>
      )}
    </section>
  );
}
