import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { CourseContext, AcademicReference, DocType } from "./types";
import type { BotResult } from "@/lib/hermes/types";
import type { TenantConfig } from "@/lib/tenant/types";
import { TIER_LIMITS } from "@/lib/tenant/types";
import {
  extractCourseContext,
  validateInputCompleteness,
  type InputIssue,
} from "./extract";
import { searchAcademicReferences } from "./references";
import { generateWithScoringLoop } from "./scoring";
import {
  startGenerationEvent,
  updateGenerationEvent,
} from "@/lib/tenant/events";
import { DriveManager } from "@/lib/google/drive";
import { convertDocxToPdf } from "@/lib/whatsapp/docx-generator";
import { buildDocx } from "@/lib/document-generation/docx-builder";
import { crossValidate, runProgrammaticTriggers, formatTriggersForPrompt } from "@/lib/standards";
import type { TriggerResult } from "@/lib/standards";
import { log } from "@/lib/log";

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

export interface PipelineInput {
  documentText: string;
  tenantConfig: TenantConfig;
  userId: string;
  channel: "whatsapp" | "web";
  supabase: SupabaseClient;
  onProgress?: (message: string) => Promise<void>;
  /** Credit reservation — pipeline confirms or releases after generation. */
  creditReservation?: {
    transactionId: string;
    source: "monthly" | "purchased";
    institutionId: string;
  } | null;
}

export interface PipelineResult {
  eventId: string;
  courseContext: CourseContext;
  issues: InputIssue[];
  refs: AcademicReference[];
  results: BotResult[];
  avgScore: number;
  driveFolderUrl: string | null;
  totalTokens: number;
  costMyr: number;
  durationMs: number;
  /** Number of documents that generated successfully (score > 0). */
  successfulDocs: number;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const DOC_TYPES: Array<{ docType: DocType; label: string; template: string }> =
  [
    {
      docType: "table4",
      label: "1. Table 4 Improvement",
      template: "table4-review-template.docx",
    },
    {
      docType: "textbook",
      label: "2. Textbook Outline",
      template: "textbook-template.docx",
    },
    {
      docType: "lesson_plan",
      label: "3. Lesson Plan",
      template: "lesson-plan-template.docx",
    },
    {
      docType: "jsu",
      label: "4. JSU CLO-PLO Analysis",
      template: "jsu-cloplo-template.docx",
    },
    {
      docType: "cap",
      label: "5. Course Assessment Plan",
      template: "cap-template.docx",
    },
    {
      docType: "teaching_activities",
      label: "6. Teaching Activities",
      template: "teaching-activities-template.docx",
    },
    {
      docType: "cqi",
      label: "7. CQI Report",
      template: "cqi-template.docx",
    },
  ];

// OpenRouter cost per million tokens (approximate for deepseek models)
const COST_PER_MILLION_INPUT = 0.14; // USD
const COST_PER_MILLION_OUTPUT = 0.28; // USD
const USD_TO_MYR = 4.7;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function resolveApiKey(tenant: TenantConfig): string {
  if (tenant.aiProvider === "byok" && tenant.aiApiKey) {
    return tenant.aiApiKey;
  }
  const envKey = process.env.ANTHROPIC_API_KEY ?? process.env.OPENROUTER_API_KEY;
  if (!envKey) {
    throw new Error("No AI API key configured (tenant BYOK or environment)");
  }
  return envKey;
}

function resolveModel(): string {
  return process.env.COPPA_AI_MODEL ?? "deepseek-v4.1-flash-1017";
}

function resolveApiUrl(): string {
  return process.env.AI_API_URL ?? "https://router.ariaseta.com/api/v1";
}

function createLlmCall(
  apiKey: string,
  model: string,
): (system: string, user: string, mode?: "extract" | "generate") => Promise<string> {
  const baseUrl = resolveApiUrl();
  log.info("pipeline: llm config", { baseUrl, model, keyPrefix: apiKey.slice(0, 8) });
  return async (system: string, user: string, mode: "extract" | "generate" = "extract"): Promise<string> => {
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        temperature: 0.3,
        max_tokens: 65536,
      }),
    });

    if (!res.ok) {
      const text = await res.text();
      log.error("pipeline: LLM API error", { status: res.status, body: text.slice(0, 200), model, baseUrl });
      throw new Error(`LLM API error (${res.status}): ${text.slice(0, 100)}`);
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data.choices?.[0]?.message?.content;
    if (!content) {
      throw new Error("Empty response from OpenRouter API");
    }
    return content;
  };
}

function estimateCost(
  inputTokens: number,
  outputTokens: number,
): { costUsd: number; costMyr: number } {
  const costUsd =
    (inputTokens / 1_000_000) * COST_PER_MILLION_INPUT +
    (outputTokens / 1_000_000) * COST_PER_MILLION_OUTPUT;
  return { costUsd, costMyr: costUsd * USD_TO_MYR };
}

// ---------------------------------------------------------------------------
// runPipeline
// ---------------------------------------------------------------------------

export async function runPipeline(
  input: PipelineInput,
): Promise<PipelineResult> {
  const startTime = Date.now();
  const { documentText, tenantConfig, userId, channel, supabase, onProgress } =
    input;
  const progress = onProgress ?? (() => Promise.resolve());
  const tierLimits = TIER_LIMITS[tenantConfig.tier];

  // 1. Resolve API key and model
  const apiKey = resolveApiKey(tenantConfig);
  const model = resolveModel();

  // 2. Create LLM call function
  const llmCall = createLlmCall(apiKey, model);

  // 3. Extract course context
  await progress("Extracting course information from document...");
  const courseContext = await extractCourseContext(documentText, { llmCall });

  // 4. Start generation event
  if (!tenantConfig.institutionId) {
    throw new Error(`Pipeline: tenantConfig.institutionId is falsy (${tenantConfig.institutionId}). Config keys: ${Object.keys(tenantConfig).join(",")}`);
  }
  log.info("pipeline: starting generation event", { institutionId: tenantConfig.institutionId, userId, channel });
  const eventId = await startGenerationEvent(supabase, {
    institutionId: tenantConfig.institutionId,
    userId,
    courseCode: courseContext.course.code,
    courseName: courseContext.course.name,
    channel,
    model,
  });

  log.info("pipeline: generation event started", {
    eventId,
    courseCode: courseContext.course.code,
  });

  // Auto-create/update course record so JARVIS find_courses can discover it
  try {
    const { data: existingCourse } = await supabase
      .from("courses")
      .select("id")
      .eq("institution_id", tenantConfig.institutionId)
      .eq("code", courseContext.course.code)
      .maybeSingle();

    if (existingCourse) {
      await supabase.from("courses").update({
        name: courseContext.course.name,
        credits: courseContext.course.credits || null,
        updated_at: new Date().toISOString(),
      }).eq("id", existingCourse.id);
      log.info("pipeline: updated existing course record", { courseId: existingCourse.id, code: courseContext.course.code });
    } else {
      const { data: newCourse } = await supabase.from("courses").insert({
        institution_id: tenantConfig.institutionId,
        code: courseContext.course.code,
        name: courseContext.course.name,
        credits: courseContext.course.credits || null,
      }).select("id").single();
      log.info("pipeline: created new course record", { courseId: newCourse?.id, code: courseContext.course.code });
    }
  } catch (err) {
    // Non-fatal — course linking is a convenience for JARVIS, not critical to generation
    log.warn("pipeline: course upsert failed", { err: err instanceof Error ? err.message : String(err) });
  }

  // Backfill SQL for existing generation_events without a course record:
  // INSERT INTO courses (institution_id, code, name)
  // SELECT DISTINCT ge.institution_id, ge.course_code, ge.course_name
  // FROM generation_events ge
  // WHERE ge.status = 'completed'
  //   AND NOT EXISTS (
  //     SELECT 1 FROM courses c
  //     WHERE c.institution_id = ge.institution_id AND c.code = ge.course_code
  //   );

  try {
    // 5. Report extracted summary
    await progress(
      `Extracted: ${courseContext.course.code} - ${courseContext.course.name} ` +
        `(${courseContext.clos.length} CLOs, ${courseContext.topics.length} topics)`,
    );

    // 6. Validate input completeness
    const issues = validateInputCompleteness(courseContext);
    if (issues.length > 0) {
      const issueMessages = issues.map(
        (i) => `[${i.severity.toUpperCase()}] ${i.field}: ${i.message}`,
      );
      await progress(
        `Input validation: ${issues.length} issue(s) found.\n${issueMessages.join("\n")}`,
      );
    }

    // 7. Search academic references
    await progress("Searching academic references (OpenAlex)...");
    const cloKeywords = courseContext.clos.map((c) => c.statement.split(" ").slice(0, 3).join(" "));
    let refs: AcademicReference[] = [];
    try {
      const allRefs = await searchAcademicReferences({
        courseName: courseContext.course.name,
        cloKeywords,
      });
      refs = allRefs.slice(0, tierLimits.maxRefs);
      await progress(`Found ${refs.length} academic reference(s).`);
    } catch (err) {
      log.warn("pipeline: OpenAlex search failed, continuing without references", {
        err: err instanceof Error ? err : new Error(String(err)),
      });
      await progress("Reference search failed; continuing without external references.");
    }

    // 8. Run programmatic CQI triggers (before generation so results feed into CQI doc)
    await progress("Running MQA compliance triggers...");
    const triggerResults = runProgrammaticTriggers(courseContext, refs);
    const triggerFlags = triggerResults.filter((t) => t.status === "flag");
    if (triggerFlags.length > 0) {
      await progress(
        `CQI triggers: ${triggerFlags.length} flag(s) — ` +
          triggerFlags.map((t) => `T${t.trigger}`).join(", "),
      );
    }
    const cqiTriggerContext = formatTriggersForPrompt(triggerResults);

    // 9. Update event status to "generating"
    await updateGenerationEvent(supabase, eventId, { status: "generating" });

    // 10. Generate documents with scoring loop
    const results: BotResult[] = [];
    let totalInputTokens = 0;
    let totalOutputTokens = 0;
    let totalRetries = 0;

    for (const { docType, label } of DOC_TYPES) {
      await progress(`Generating ${label}...`);
      try {
        // Inject trigger findings + student data notice as extra context for CQI document
        const extraContext = docType === "cqi"
          ? (cqiTriggerContext +
            "\n\nIMPORTANT — DATA AVAILABILITY:" +
            "\n- AVAILABLE: Course info, CLOs, PLOs, CLO-PLO mapping, assessments, topics, SLT — USE these fully in sections like clo_plo_mapping, rubric_findings, action_plan." +
            "\n- NOT AVAILABLE: Student marks, grades, pass rates, class mean, attainment rates — these are ONLY for sections student_performance and clo_attainment." +
            "\n- For student_performance and clo_attainment ONLY: use [DATA REQUIRED — insert actual value] placeholders." +
            "\n- For executive_summary: write the structure but use [DATA REQUIRED] for specific statistics (class mean, pass rate)." +
            "\n- For ALL OTHER sections (clo_plo_mapping, rubric_findings, action_plan, cqi_statement, measurement_notes): generate FULL content using the available course data. Do NOT leave tables empty.")
          : undefined;
        const scoringResult = await generateWithScoringLoop(
          docType,
          courseContext,
          refs,
          {
            llmCall,
            maxRetries: tierLimits.maxRetries,
            qualityTarget: tierLimits.qualityTarget,
            extraContext,
          },
        );

        // Estimate token usage (approximation based on content size)
        const contentSize = JSON.stringify(scoringResult.assembled).length;
        const estInputTokens = Math.ceil(contentSize * 0.5);
        const estOutputTokens = Math.ceil(contentSize * 0.3);

        const botResult: BotResult = {
          docType,
          assembled: scoringResult.assembled,
          score: scoringResult.validation.score,
          passed: scoringResult.validation.passed,
          retriesUsed: scoringResult.retriesUsed,
          inputTokens: estInputTokens,
          outputTokens: estOutputTokens,
          failures: scoringResult.validation.failures,
        };

        results.push(botResult);
        totalInputTokens += estInputTokens;
        totalOutputTokens += estOutputTokens;
        totalRetries += scoringResult.retriesUsed;

        await progress(
          `${label}: score ${scoringResult.validation.score}/100` +
            (scoringResult.retriesUsed > 0
              ? ` (${scoringResult.retriesUsed} retries)`
              : ""),
        );
      } catch (err) {
        log.error("pipeline: document generation failed", {
          docType,
          err: err instanceof Error ? err : new Error(String(err)),
        });
        await progress(`${label}: generation failed, skipping.`);
      }
    }

    // Credit confirmation/release based on successful document count
    const successfulDocs = results.filter(r => r.score > 0).length;

    if (input.creditReservation) {
      const { confirmCredit, releaseCredit } = await import("@/lib/credits/balance");
      if (successfulDocs >= 4) {
        await confirmCredit(supabase, input.creditReservation.institutionId, eventId);
        log.info("pipeline: credit confirmed", { eventId, successfulDocs });
      } else {
        await releaseCredit(supabase, input.creditReservation.institutionId, eventId, input.creditReservation.source);
        log.info("pipeline: credit released", { eventId, successfulDocs });
        await progress("Generation mostly failed. Your credit has been returned.");
      }
    }

    // 10b. Cross-document consistency check
    await progress("Checking cross-document consistency...");
    const docMap = new Map<DocType, Record<string, unknown>>();
    for (const r of results) {
      docMap.set(r.docType as DocType, r.assembled as unknown as Record<string, unknown>);
    }
    const crossDocResults = crossValidate(docMap);
    const crossDocFailures = crossDocResults.filter((c) => !c.passed);
    if (crossDocFailures.length > 0) {
      await progress(
        `Cross-doc: ${crossDocFailures.length} inconsistency(ies) — ` +
          crossDocFailures.map((c) => c.check).join(", "),
      );

      // 10c. Targeted re-generation for cross-doc failures
      // For each failure, re-generate the cheaper document with constraints
      // from the authoritative document. Only attempt one repair cycle.
      const repairMap: Record<string, { target: DocType; source: DocType }> = {
        assessment_weights_match: { target: "jsu", source: "cap" },
        slt_consistent: { target: "lesson_plan", source: "table4" },
        weekly_topics_match: { target: "teaching_activities", source: "lesson_plan" },
        clo_definitions_match: { target: "lesson_plan", source: "table4" },
      };

      for (const failure of crossDocFailures) {
        const repair = repairMap[failure.check];
        if (!repair) continue;

        const sourceResult = results.find((r) => r.docType === repair.source);
        if (!sourceResult) continue;

        await progress(`Repairing ${repair.target} to match ${repair.source} (${failure.check})...`);

        try {
          const constraintContext = [
            `<cross_doc_constraint>`,
            `The ${repair.target} document MUST be consistent with the ${repair.source} document.`,
            `Specifically: ${failure.reason}`,
            ``,
            `Reference data from ${repair.source}:`,
            JSON.stringify(sourceResult.assembled).slice(0, 4000),
            `</cross_doc_constraint>`,
          ].join("\n");

          const repairResult = await generateWithScoringLoop(
            repair.target,
            courseContext,
            refs,
            {
              llmCall,
              maxRetries: 0, // Single attempt for repair
              qualityTarget: tierLimits.qualityTarget,
              extraContext: repair.target === "cqi" ? `${cqiTriggerContext}\n${constraintContext}` : constraintContext,
            },
          );

          // Replace the original result if repair scored better
          const originalIdx = results.findIndex((r) => r.docType === repair.target);
          if (originalIdx >= 0 && repairResult.validation.score >= results[originalIdx]!.score) {
            const contentSize = JSON.stringify(repairResult.assembled).length;
            results[originalIdx] = {
              docType: repair.target,
              assembled: repairResult.assembled,
              score: repairResult.validation.score,
              passed: repairResult.validation.passed,
              retriesUsed: repairResult.retriesUsed,
              inputTokens: Math.ceil(contentSize * 0.5),
              outputTokens: Math.ceil(contentSize * 0.3),
              failures: repairResult.validation.failures,
            };
            // Update docMap for potential subsequent cross-doc re-checks
            docMap.set(repair.target, repairResult.assembled as unknown as Record<string, unknown>);
            await progress(`Repaired ${repair.target}: score ${repairResult.validation.score}/100`);
          } else {
            await progress(`Repair for ${repair.target} did not improve score, keeping original.`);
          }
        } catch (err) {
          log.error("pipeline: cross-doc repair failed", {
            target: repair.target,
            check: failure.check,
            err: err instanceof Error ? err : new Error(String(err)),
          });
          await progress(`Repair for ${repair.target} failed, keeping original.`);
        }
      }
    }

    // 11. Generate DOCX + PDF documents (content-driven, not template-filling)
    await progress("Generating DOCX & PDF documents...");
    const docTitles: Record<string, string> = {
      table4: "Table 4: Course Information Review",
      textbook: "Textbook Outline",
      lesson_plan: "Lesson Plan & Assessment Briefs",
      jsu: "JSU CLO-PLO Analysis",
      cap: "Course Assessment Plan",
      teaching_activities: "Teaching Activities Proposal",
      cqi: "Continuous Quality Improvement Report",
    };
    const pdfBuffers: Array<{ docType: DocType; label: string; buffer: Buffer; docxBuffer: Buffer }> = [];

    for (const { docType, label } of DOC_TYPES) {
      const result = results.find((r) => r.docType === docType);
      if (!result) continue;

      try {
        const docxBuffer = await buildDocx({
          courseCode: courseContext.course.code,
          courseName: courseContext.course.name,
          institution: undefined, // Uses default from buildDocx
          programme: courseContext.course.programme || undefined,
          docType,
          docTitle: docTitles[docType] ?? label,
          data: result.assembled as unknown as Record<string, string>,
          triggers: docType === "cqi" ? triggerResults : undefined,
        });

        const pdfBuffer = await convertDocxToPdf(docxBuffer);
        if (pdfBuffer) {
          pdfBuffers.push({ docType, label, buffer: pdfBuffer, docxBuffer });
        } else {
          // PDF conversion unavailable — still keep the DOCX
          pdfBuffers.push({ docType, label, buffer: docxBuffer, docxBuffer });
          log.warn("pipeline: PDF conversion returned null, uploading DOCX instead", { docType });
        }
      } catch (err) {
        log.error("pipeline: document generation failed", {
          docType,
          err: err instanceof Error ? err : new Error(String(err)),
        });
      }
    }

    // 11a. Store in Supabase Storage as fallback (users can download even without Drive)
    const storedPaths: Array<{ docType: DocType; storagePath: string; format: string }> = [];
    if (pdfBuffers.length > 0) {
      await progress("Storing documents in Supabase Storage...");
      for (const { docType, docxBuffer } of pdfBuffers) {
        try {
          const storagePath = `coursefiles/${eventId}/${courseContext.course.code}_${docType}.docx`;
          const { error: upErr } = await supabase.storage
            .from("generated-files")
            .upload(storagePath, docxBuffer, {
              contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
              upsert: true,
            });
          if (upErr) {
            // Bucket may not exist yet — log and continue. Created via:
            //   INSERT INTO storage.buckets (id, name, public, file_size_limit)
            //   VALUES ('generated-files', 'generated-files', false, 26214400);
            log.warn("pipeline: Supabase Storage upload failed (bucket may not exist)", {
              docType,
              message: upErr.message,
            });
          } else {
            storedPaths.push({ docType, storagePath, format: "docx" });
          }
        } catch (err) {
          log.warn("pipeline: Supabase Storage upload error", {
            docType,
            err: err instanceof Error ? err : new Error(String(err)),
          });
        }
      }
      if (storedPaths.length > 0) {
        await progress(`Stored ${storedPaths.length} document(s) in Supabase Storage.`);
      }
    }

    // 11b. Save document records to coursefile_documents (storage paths for download)
    for (const stored of storedPaths) {
      const result = results.find((r) => r.docType === stored.docType);
      try {
        await supabase.from("coursefile_documents").insert({
          generation_id: eventId,
          institution_id: tenantConfig.institutionId,
          doc_type: stored.docType,
          title: `${courseContext.course.code} - ${docTitles[stored.docType] ?? stored.docType}`,
          file_path: stored.storagePath,
          file_format: stored.format,
          quality_score: result?.score ?? null,
        });
      } catch (err) {
        log.warn("pipeline: failed to record coursefile_document", {
          docType: stored.docType,
          err: err instanceof Error ? err : new Error(String(err)),
        });
      }
    }

    // 11c. Upload to Google Drive if connected
    let driveFolderUrl: string | null = null;

    if (
      tenantConfig.googleDriveConnected &&
      tenantConfig.googleDriveToken &&
      tenantConfig.googleDriveFolderId &&
      pdfBuffers.length > 0
    ) {
      await progress("Uploading to Google Drive...");
      try {
        const drive = new DriveManager(tenantConfig.googleDriveToken);
        const dateStr = new Date().toISOString().slice(0, 10);
        const folder = await drive.createCourseFolder(
          tenantConfig.googleDriveFolderId,
          courseContext.course.code,
          dateStr,
        );
        driveFolderUrl = folder.webViewLink;

        for (const { docType, buffer } of pdfBuffers) {
          const fileName = `${courseContext.course.code}_${docType}.pdf`;
          await drive.uploadPdf(fileName, buffer, folder.id);
        }

        await progress(`Uploaded ${pdfBuffers.length} PDF(s) to Google Drive.`);
      } catch (err) {
        log.error("pipeline: Google Drive upload failed", {
          err: err instanceof Error ? err : new Error(String(err)),
        });
        await progress("Google Drive upload failed; documents generated locally.");
        driveFolderUrl = null;
      }
    }

    // 12. Compute final metrics
    const durationMs = Date.now() - startTime;
    const totalTokens = totalInputTokens + totalOutputTokens;
    const { costUsd, costMyr } = estimateCost(totalInputTokens, totalOutputTokens);
    const avgScore =
      results.length > 0
        ? Math.round(
            results.reduce((sum, r) => sum + r.score, 0) / results.length,
          )
        : 0;

    // 13. Complete generation event
    await updateGenerationEvent(supabase, eventId, {
      status: "completed",
      documentsGenerated: results.length,
      avgQualityScore: avgScore,
      retriesUsed: totalRetries,
      inputTokens: totalInputTokens,
      outputTokens: totalOutputTokens,
      totalTokens,
      costUsd,
      costMyr,
      durationMs,
      driveFolderUrl,
      completedAt: new Date().toISOString(),
    });

    log.info("pipeline: generation completed", {
      eventId,
      documents: results.length,
      avgScore,
      durationMs,
    });

    await progress(
      `Generation complete: ${results.length} documents, avg score ${avgScore}/100, ${(durationMs / 1000).toFixed(1)}s`,
    );

    return {
      eventId,
      courseContext,
      issues,
      refs,
      results,
      avgScore,
      driveFolderUrl,
      totalTokens,
      costMyr,
      durationMs,
      successfulDocs,
    };
  } catch (err) {
    // Mark the event as failed
    const durationMs = Date.now() - startTime;
    try {
      await updateGenerationEvent(supabase, eventId, {
        status: "failed",
        durationMs,
        completedAt: new Date().toISOString(),
      });
    } catch (updateErr) {
      log.error("pipeline: failed to update event status to failed", {
        err: updateErr instanceof Error ? updateErr : new Error(String(updateErr)),
      });
    }

    log.error("pipeline: fatal error", {
      eventId,
      err: err instanceof Error ? err : new Error(String(err)),
    });

    throw err;
  }
}
