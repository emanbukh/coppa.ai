import type { Metadata } from "next";
import { ActionForm } from "@/components/app/action-form";
import { KnowledgeUpload } from "@/components/settings/knowledge-upload";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { deleteKnowledgeSource, retryKnowledgeSource } from "@/lib/actions/knowledge";
import { requireMembership } from "@/lib/auth/dal";
import { buildSearchQuery } from "@/lib/knowledge/query";
import { can } from "@/lib/rbac/roles";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Knowledge base" };
const dateFmt = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium" });
const STATUS = { queued: "outline", processing: "secondary", ready: "default", failed: "destructive" } as const;

export default async function KnowledgePage({ searchParams }: PageProps<"/workspace/settings/knowledge">) {
  const membership = await requireMembership();
  const manage = can(membership.role, "knowledge.manage");
  const supabase = await createClient();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 300) : "";

  const [{ data: sources }, search] = await Promise.all([
    supabase
      .from("knowledge_sources")
      .select("id, title, file_name, size_bytes, status, error, chunk_count, created_at")
      .eq("institution_id", membership.institutionId)
      .order("created_at", { ascending: false }),
    q && buildSearchQuery(q)
      ? supabase.rpc("search_knowledge", { p_institution: membership.institutionId, p_query: buildSearchQuery(q)!, p_limit: 5 })
      : Promise.resolve({ data: null }),
  ]);

  return (
    <div className="grid gap-6">
      <p className="text-sm text-muted-foreground">
        Upload your institution&apos;s official documents (academic regulations, programme handbooks, QA manuals). Agents search
        them for each request and cite excerpts as [S1], [S2]… Text stays in your coursefile.ai database; only the excerpts
        relevant to a request are sent to the AI provider.
      </p>

      {manage && (
        <Card>
          <CardHeader>
            <CardTitle>Add a document</CardTitle>
            <CardDescription>Scanned PDFs without a text layer are not supported yet.</CardDescription>
          </CardHeader>
          <CardContent>
            <KnowledgeUpload />
          </CardContent>
        </Card>
      )}

      <section aria-labelledby="sources-heading" className="grid gap-3">
        <h2 id="sources-heading" className="font-semibold">Sources</h2>
        {sources && sources.length > 0 ? (
          <ul className="grid gap-2">
            {sources.map((s) => (
              <li key={s.id} className="flex flex-wrap items-start justify-between gap-3 rounded-xl border bg-card p-4">
                <div>
                  <p className="font-medium">
                    {s.title} <Badge variant={STATUS[s.status as keyof typeof STATUS] ?? "outline"}>{s.status}</Badge>
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {s.file_name} · {(s.size_bytes / 1024).toFixed(0)} KB · {s.chunk_count} passages · added {dateFmt.format(new Date(s.created_at))}
                  </p>
                  {s.error && <p className="mt-1 text-sm text-destructive">{s.error}</p>}
                </div>
                {manage && (
                  <div className="flex gap-2">
                    {(s.status === "failed" || s.status === "queued") && (
                      <ActionForm action={retryKnowledgeSource} submitLabel="Retry processing" size="sm" variant="outline">
                        <input type="hidden" name="id" value={s.id} />
                      </ActionForm>
                    )}
                    <ActionForm action={deleteKnowledgeSource} submitLabel="Delete" size="sm" variant="ghost" pendingLabel="Deleting…">
                      <input type="hidden" name="id" value={s.id} />
                    </ActionForm>
                  </div>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No documents yet.</p>
        )}
      </section>

      <section aria-labelledby="kb-search-heading" className="grid gap-3">
        <h2 id="kb-search-heading" className="font-semibold">Test search</h2>
        <form className="flex gap-2" role="search">
          <label htmlFor="kb-q" className="sr-only">Search the knowledge base</label>
          <Input id="kb-q" name="q" defaultValue={q} placeholder="e.g. final examination weightage" />
          <Button type="submit" variant="outline">Search</Button>
        </form>
        {search.data && (
          search.data.length === 0 ? (
            <p className="text-sm text-muted-foreground">No matching passages.</p>
          ) : (
            <ol className="grid gap-2">
              {search.data.map((r, i) => (
                <li key={r.chunk_id} className="rounded-xl border bg-card p-3 text-sm">
                  <p className="text-xs font-medium text-primary">S{i + 1} · {r.title}</p>
                  <p className="mt-1 line-clamp-4 whitespace-pre-wrap">{r.content}</p>
                </li>
              ))}
            </ol>
          )
        )}
      </section>
    </div>
  );
}
