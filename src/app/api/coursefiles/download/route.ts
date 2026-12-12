import "server-only";
import { getCurrentUser, getActiveMembership } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { jsonError } from "@/lib/http/errors";
import { TIER_LIMITS } from "@/lib/tenant/types";

export const dynamic = "force-dynamic";

/**
 * GET /api/coursefiles/download?path=coursefiles/...&format=docx
 * Downloads a generated coursefile from Supabase Storage.
 * Requires authenticated user with membership in the institution that owns the file.
 */
export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) return jsonError(401, "unauthenticated", "Sign in required.");

  const membership = await getActiveMembership();
  if (!membership) return jsonError(403, "no_institution", "No active institution.");

  const supabase = await createClient();

  const { getTenantConfig } = await import("@/lib/tenant/config");
  const tenantConfig = await getTenantConfig(supabase, membership.institutionId);

  const url = new URL(request.url);
  const format = url.searchParams.get("format") ?? "docx";
  const limits = TIER_LIMITS[tenantConfig?.tier ?? "free"];
  // PDF is allowed for all tiers, DOCX requires canDownloadDocx
  if (format !== "pdf" && !limits.canDownloadDocx) {
    return jsonError(403, "upgrade_required", "DOCX download requires Basic or Pro plan.");
  }

  const storagePath = url.searchParams.get("path");
  if (!storagePath) return jsonError(400, "missing_path", "Storage path is required.");

  // Verify the document belongs to this user's institution
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: doc } = await (supabase as any)
    .from("coursefile_documents")
    .select("id, institution_id, title, file_format")
    .eq("file_path", storagePath)
    .eq("institution_id", membership.institutionId)
    .maybeSingle();

  if (!doc) return jsonError(404, "not_found", "Document not found.");

  // Download from Supabase Storage
  const { data: fileData, error: dlErr } = await supabase.storage
    .from("generated-files")
    .download(storagePath);

  if (dlErr || !fileData) {
    return jsonError(500, "download_failed", "Could not download file.");
  }

  const docxBuffer = Buffer.from(await fileData.arrayBuffer());
  const baseName = (storagePath.split("/").pop() ?? "document.docx").replace(/\.docx$/, "");

  if (format === "pdf") {
    // Convert DOCX to PDF using LibreOffice headless
    try {
      const { promisify } = await import("node:util");
      const { convert } = await import("libreoffice-convert");
      const convertAsync = promisify(convert);
      const pdfBuffer = Buffer.from(await convertAsync(docxBuffer, ".pdf", undefined));
      return new Response(pdfBuffer, {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="${baseName}.pdf"`,
          "Content-Length": String(pdfBuffer.length),
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return jsonError(500, "pdf_conversion_failed", `PDF conversion failed: ${msg.slice(0, 100)}`);
    }
  }

  // Default: return DOCX
  return new Response(docxBuffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "Content-Disposition": `attachment; filename="${baseName}.docx"`,
      "Content-Length": String(docxBuffer.length),
    },
  });
}
