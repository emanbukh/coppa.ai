import type { LlmProvider } from "../ai/types";
import { getExtractSchema } from "../prompts/schemas";
import { EXTRACT_SYSTEM_PROMPT, ANALYZE_SYSTEM_PROMPT } from "../prompts/system-prompts";
import { buildAnalysisPrompt } from "../prompts/analysis-prompts";
import { computeDocumentData, type ComputeMetadata } from "../compute";
import { runCodeChecks, expandThinFields } from "../validate";
import { flattenForTemplate } from "../whatsapp/docx-generator";
import { log } from "../log";

export interface PipelineResult {
  data: Record<string, string>;
  extractMs: number;
  analyzeMs: number;
  validateMs: number;
}

export async function runDocumentPipeline(
  provider: LlmProvider,
  docType: string,
  documentContent: string,
  metadata: ComputeMetadata,
): Promise<PipelineResult> {
  const t0 = Date.now();

  // Pass 1: EXTRACT — uses generateStructured for schema compliance
  const schema = getExtractSchema(docType);
  if (!schema) throw new Error(`No extraction schema for docType: ${docType}`);

  const extractResult = await provider.generateStructured({
    system: EXTRACT_SYSTEM_PROMPT,
    prompt: `Extract structured data from this Table 4 document.\n\nDOCUMENT:\n${documentContent.slice(0, 25000)}`,
    schema,
  });

  if (!extractResult.ok) {
    throw new Error(`Extraction failed: ${extractResult.reason} — ${extractResult.detail ?? ""}`);
  }

  const extracted = extractResult.data as Record<string, unknown>;
  const extractMs = Date.now() - t0;
  log.info("pipeline.extract_done", { docType, ms: extractMs });

  // COMPUTE — deterministic code, no LLM
  const computed = computeDocumentData(docType, extracted, metadata);

  // Pass 2: ANALYZE — uses generateStructured for reliable JSON output
  const t1 = Date.now();
  const analysisPrompt = buildAnalysisPrompt(
    docType,
    extracted,
    computed as Record<string, unknown>,
  );

  // Use a permissive schema — accept any string fields the LLM returns
  const { z } = await import("zod");
  const analysisSchema = z.record(z.string(), z.string());

  let analysis: Record<string, unknown> = {};
  const analyzeResult = await provider.generateStructured({
    system: ANALYZE_SYSTEM_PROMPT,
    prompt: analysisPrompt,
    schema: analysisSchema,
  });

  if (analyzeResult.ok) {
    analysis = analyzeResult.data;
    log.info("pipeline.analyze_ok", { docType, ms: Date.now() - t1, keys: Object.keys(analysis).length, sampleKeys: Object.keys(analysis).slice(0, 5).join(",") });
  } else {
    log.error("pipeline.analyze_structured_failed", { docType, reason: analyzeResult.reason, detail: (analyzeResult.detail ?? "").slice(0, 200) });
    // Fallback: try streamChat as backup
    let analysisText = "";
    for await (const event of provider.streamChat({
      system: ANALYZE_SYSTEM_PROMPT,
      messages: [{ role: "user", content: analysisPrompt + "\n\nRespond with ONLY valid JSON." }],
    })) {
      if (event.type === "text") analysisText += event.text;
    }
    try {
      let cleaned = analysisText.trim();
      if (cleaned.startsWith("```")) cleaned = cleaned.replace(/^```json?\n?/, "").replace(/\n?```$/, "");
      const start = cleaned.indexOf("{");
      const end = cleaned.lastIndexOf("}");
      if (start !== -1 && end !== -1) {
        analysis = JSON.parse(cleaned.slice(start, end + 1));
      }
    } catch {
      log.error("pipeline.analysis_parse_failed", { docType, raw: analysisText.slice(0, 200) });
    }
  }
  const analyzeMs = Date.now() - t1;

  // MERGE all sources
  const flatExtracted = flattenForTemplate(extracted);
  const flatAnalysis = flattenForTemplate(analysis);
  const merged = { ...flatExtracted, ...computed, ...flatAnalysis };
  log.info("pipeline.merge", { docType, extractKeys: Object.keys(flatExtracted).length, computeKeys: Object.keys(computed).length, analysisKeys: Object.keys(flatAnalysis).length, totalKeys: Object.keys(merged).length });

  // Pass 3: VALIDATE
  const t2 = Date.now();
  const validation = runCodeChecks(docType, merged);
  if (!validation.valid) {
    log.info("pipeline.validation_issues", { docType, count: validation.issues.length });
    try {
      const fixes = await expandThinFields(provider, docType, merged, validation.issues);
      Object.assign(merged, fixes);
    } catch (err) {
      log.error("pipeline.validation_expand_failed", { docType, err });
    }
  }
  const validateMs = Date.now() - t2;

  return { data: merged, extractMs, analyzeMs, validateMs };
}
