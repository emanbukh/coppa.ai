import "server-only";
import { NextResponse } from "next/server";
import { getCurrentUser, getActiveMembership, mfaPending } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { getTenantConfig, createTenantConfig } from "@/lib/tenant/config";
import { getMonthlyGenerationCount } from "@/lib/tenant/events";
import { TIER_LIMITS } from "@/lib/tenant/types";
import { runPipeline } from "@/lib/coursefile/pipeline";
import { jsonError } from "@/lib/http/errors";

export const dynamic = "force-dynamic";
// Generation can take 3-5 minutes — extend the timeout
export const maxDuration = 300;

const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10 MB

const SUPPORTED = new Set([
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-excel.sheet.macroenabled.12",
  "application/vnd.ms-excel",
]);

async function extractText(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const mime = file.type;

  if (mime === "application/pdf") {
    const { getDocumentProxy, extractText: pdfExtractText } = await import("unpdf");
    const pdf = await getDocumentProxy(bytes);
    const { text } = await pdfExtractText(pdf, { mergePages: true });
    return text;
  }

  if (
    mime === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
    mime === "application/msword"
  ) {
    const mammoth = await import("mammoth");
    const result = await mammoth.extractRawText({ buffer: Buffer.from(bytes) });
    return result.value;
  }

  if (
    mime === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" ||
    mime === "application/vnd.ms-excel.sheet.macroenabled.12" ||
    mime === "application/vnd.ms-excel"
  ) {
    const { extractXlsxText } = await import("@/lib/whatsapp/xlsx-extract");
    return extractXlsxText(bytes);
  }

  throw new Error(`Unsupported MIME type: ${mime}`);
}

export async function POST(request: Request) {
  // Auth
  const user = await getCurrentUser();
  if (!user) return jsonError(401, "unauthenticated", "Sign in to generate documents.");
  if (await mfaPending()) return jsonError(401, "mfa_required", "Two-factor verification required.");

  const membership = await getActiveMembership();
  if (!membership) return jsonError(403, "no_membership", "No active institution membership.");

  const supabase = await createClient();

  // Tenant config
  let config = await getTenantConfig(supabase, membership.institutionId);
  if (!config) {
    config = await createTenantConfig(supabase, membership.institutionId);
  }

  // Tier limit check
  // TODO: replace with credit check (Task 3+)
  const limits = TIER_LIMITS[config.tier];
  const creditCap = limits.monthlyCredits + limits.freeCredits; // 0 /* TODO: credit check */
  if (creditCap > 0) {
    const monthlyCount = await getMonthlyGenerationCount(supabase, membership.institutionId);
    if (monthlyCount >= creditCap) {
      return jsonError(
        429,
        "tier_limit_reached",
        `Your ${config.tier} plan allows ${creditCap} generation(s) per month. You have used all ${monthlyCount} this month.`,
      );
    }
  }

  // Parse multipart form
  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return jsonError(400, "invalid_form", "Request must be multipart/form-data.");
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return jsonError(400, "missing_file", "A file field is required.");
  }

  if (file.size === 0) {
    return jsonError(400, "empty_file", "The uploaded file is empty.");
  }

  if (file.size > MAX_FILE_SIZE) {
    return jsonError(400, "file_too_large", "File must be 10 MB or smaller.");
  }

  if (!SUPPORTED.has(file.type)) {
    return jsonError(
      415,
      "unsupported_type",
      "Unsupported file type. Upload a PDF, Word (.docx), or Excel (.xlsx/.xlsm) file.",
    );
  }

  // Magic byte validation: reject files whose header doesn't match the claimed MIME type.
  {
    const header = new Uint8Array(await file.slice(0, 4).arrayBuffer());
    const isPdf = header[0] === 0x25 && header[1] === 0x50 && header[2] === 0x44 && header[3] === 0x46; // %PDF
    const isZip = header[0] === 0x50 && header[1] === 0x4b; // PK (ZIP — DOCX/XLSX are ZIP archives)
    if (file.type === "application/pdf" && !isPdf) {
      return jsonError(415, "magic_mismatch", "File content does not match PDF format.");
    }
    if (file.type !== "application/pdf" && !isZip) {
      return jsonError(415, "magic_mismatch", "File content does not match Office document format.");
    }
  }

  // Extract text
  let documentText: string;
  try {
    documentText = await extractText(file);
  } catch (err) {
    return jsonError(
      422,
      "extraction_failed",
      `Could not extract text from the file: ${err instanceof Error ? err.message : "unknown error"}`,
    );
  }

  if (!documentText.trim()) {
    return jsonError(422, "empty_document", "No readable text found in the file.");
  }

  // Run pipeline
  try {
    const result = await runPipeline({
      documentText,
      tenantConfig: config,
      userId: user.id,
      channel: "web",
      supabase,
      onProgress: async (message) => {
        console.log("[generate] progress:", message);
      },
    });

    return NextResponse.json(
      {
        eventId: result.eventId,
        courseCode: result.courseContext.course.code,
        courseName: result.courseContext.course.name,
        avgScore: result.avgScore,
        documentsGenerated: result.results.length,
        driveFolderUrl: result.driveFolderUrl,
        totalTokens: result.totalTokens,
        costMyr: result.costMyr,
        durationMs: result.durationMs,
        issues: result.issues,
      },
      { status: 200 },
    );
  } catch (err) {
    console.error("[generate] pipeline error:", err);
    return jsonError(
      500,
      "pipeline_failed",
      `Generation failed: ${err instanceof Error ? err.message : "unknown error"}`,
    );
  }
}
