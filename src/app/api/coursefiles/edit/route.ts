import "server-only";
import { redirect } from "next/navigation";
import { getCurrentUser, getActiveMembership } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { jsonError } from "@/lib/http/errors";
import { TIER_LIMITS } from "@/lib/tenant/types";
import type { PmNode } from "@/lib/export/model";

export const dynamic = "force-dynamic";

type DocBlock =
  | { t: "heading"; level: number; text: string }
  | { t: "p"; text: string }
  | { t: "li"; text: string; level: number; ordered: boolean }
  | { t: "table"; rows: string[][] };

const text = (value: string): PmNode[] => (value ? [{ type: "text", text: value }] : []);
const paragraph = (value = ""): PmNode => ({ type: "paragraph", content: text(value) });

/** Convert DocBlocks (from mammoth DOCX parse) to Tiptap JSON. */
function blocksToTiptap(title: string, blocks: DocBlock[]): PmNode {
  const content: PmNode[] = [{ type: "heading", attrs: { level: 1 }, content: text(title) }];
  let currentList: PmNode[] | null = null;
  let currentListType: "bulletList" | "orderedList" | null = null;

  function flushList() {
    if (currentList && currentListType) {
      content.push({ type: currentListType, content: currentList });
      currentList = null;
      currentListType = null;
    }
  }

  for (const block of blocks) {
    if (block.t === "heading") {
      flushList();
      content.push({ type: "heading", attrs: { level: block.level }, content: text(block.text) });
    } else if (block.t === "p") {
      flushList();
      content.push(paragraph(block.text));
    } else if (block.t === "li") {
      const listType = block.ordered ? "orderedList" : "bulletList";
      if (currentListType !== listType) flushList();
      if (!currentList) { currentList = []; currentListType = listType; }
      currentList.push({ type: "listItem", content: [paragraph(block.text)] });
    } else if (block.t === "table") {
      flushList();
      if (block.rows.length === 0) continue;
      const width = Math.max(...block.rows.map(r => r.length));
      const cell = (type: string, v: string): PmNode => ({ type, content: [paragraph(v)] });
      const [headerRow, ...dataRows] = block.rows;
      content.push({
        type: "table",
        content: [
          { type: "tableRow", content: Array.from({ length: width }, (_, i) => cell("tableHeader", headerRow?.[i] ?? "")) },
          ...dataRows.map(row => ({
            type: "tableRow",
            content: Array.from({ length: width }, (_, i) => cell("tableCell", row[i] ?? "")),
          })),
        ],
      });
    }
  }
  flushList();
  return { type: "doc", content };
}

/**
 * POST /api/coursefiles/edit?path=coursefiles/...
 * Downloads DOCX from storage, converts to Tiptap JSON, creates a document,
 * and redirects to the editor. Requires Basic/Pro tier.
 */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return jsonError(401, "unauthenticated", "Sign in required.");

  const membership = await getActiveMembership();
  if (!membership) return jsonError(403, "no_institution", "No active institution.");

  const supabase = await createClient();

  const { getTenantConfig } = await import("@/lib/tenant/config");
  const tenantConfig = await getTenantConfig(supabase, membership.institutionId);
  const limits = TIER_LIMITS[tenantConfig?.tier ?? "free"];
  if (!limits.canEdit) {
    return jsonError(403, "upgrade_required", "Document editing requires Basic or Pro plan.");
  }

  const url = new URL(request.url);
  const storagePath = url.searchParams.get("path");
  if (!storagePath) return jsonError(400, "missing_path", "Storage path is required.");

  // Verify the doc belongs to this institution
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: cfDoc } = await (supabase as any)
    .from("coursefile_documents")
    .select("id, institution_id, title, doc_type")
    .eq("file_path", storagePath)
    .eq("institution_id", membership.institutionId)
    .maybeSingle();

  if (!cfDoc) return jsonError(404, "not_found", "Document not found.");

  // Download DOCX from Supabase Storage
  const { data: fileData, error: dlErr } = await supabase.storage
    .from("generated-files")
    .download(storagePath);

  if (dlErr || !fileData) {
    return jsonError(500, "download_failed", "Could not download file from storage.");
  }

  // Parse DOCX to blocks using mammoth
  const bytes = new Uint8Array(await fileData.arrayBuffer());
  const mammoth = await import("mammoth");

  type MNode = { type: string; styleName?: string; children?: MNode[]; value?: string; numbering?: { level?: number; isOrdered?: boolean } };
  let tree: MNode | null = null;
  await mammoth.convertToHtml(
    { buffer: Buffer.from(bytes) },
    { transformDocument: ((doc: MNode) => ((tree = doc), doc)) as never },
  );

  const blocks: DocBlock[] = [];
  function walk(nodes: MNode[]) {
    for (const n of nodes) {
      if (n.type === "paragraph") {
        const txt = extractText(n).trim();
        if (!txt) continue;
        const style = (n.styleName ?? "").toLowerCase();
        const headingMatch = /^(heading|tajuk)\s*(\d)/.exec(style);
        if (headingMatch) blocks.push({ t: "heading", level: Math.min(Number(headingMatch[2]), 6), text: txt });
        else if (style === "title" || style === "subtitle") blocks.push({ t: "heading", level: 1, text: txt });
        else if (n.numbering) blocks.push({ t: "li", text: txt, level: Number(n.numbering.level ?? 0), ordered: Boolean(n.numbering.isOrdered) });
        else blocks.push({ t: "p", text: txt });
      } else if (n.type === "table") {
        const rows: string[][] = [];
        for (const row of (n.children ?? []).filter(r => r.type === "tableRow")) {
          rows.push((row.children ?? []).filter(c => c.type === "tableCell").map(c => extractText(c).trim()));
        }
        if (rows.length) blocks.push({ t: "table", rows });
      } else if (n.children) {
        walk(n.children);
      }
    }
  }

  function extractText(node: MNode): string {
    if (node.type === "text" || node.type === "run") return node.value ?? "";
    return (node.children ?? []).map(extractText).join("");
  }

  walk((tree as MNode | null)?.children ?? []);

  // Convert to Tiptap JSON
  const docTitle = (cfDoc as { title: string }).title ?? "Untitled";
  const tiptapContent = blocksToTiptap(docTitle, blocks);

  // Create a new editable document in the documents table
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;
  const { data: newDoc, error: createErr } = await db
    .from("documents")
    .insert({
      institution_id: membership.institutionId,
      title: docTitle,
      status: "draft",
      created_by: user.id,
    })
    .select("id")
    .single();

  if (createErr || !newDoc) {
    return jsonError(500, "create_failed", "Could not create document.");
  }

  const docId = (newDoc as { id: string }).id;

  // Create initial version with the converted content
  await db.from("document_versions").insert({
    document_id: docId,
    version: 1,
    content: tiptapContent,
    created_by: user.id,
  });

  // Redirect to the editor
  redirect(`/workspace/documents/${docId}`);
}
