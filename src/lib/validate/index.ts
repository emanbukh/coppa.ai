import { DEPTH_REQUIREMENTS, type FieldRequirement } from "../prompts/analysis-prompts";
import type { LlmProvider } from "../ai/types";

export interface FieldIssue {
  field: string;
  issue: "empty" | "too_short" | "too_few_items";
  actual?: number;
  required?: number;
}

export interface ValidationResult {
  valid: boolean;
  issues: FieldIssue[];
}

function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function itemCount(text: string): number {
  return text.trim().split("\n").filter((l) => l.trim().length > 0).length;
}

export function runCodeChecks(docType: string, data: Record<string, string>): ValidationResult {
  const reqs = DEPTH_REQUIREMENTS[docType];
  if (!reqs) return { valid: true, issues: [] };
  const issues: FieldIssue[] = [];
  for (const [field, req] of Object.entries(reqs)) {
    const value = data[field] ?? "";
    if (value.trim() === "") { issues.push({ field, issue: "empty" }); continue; }
    if (req.minWords && wordCount(value) < req.minWords)
      issues.push({ field, issue: "too_short", actual: wordCount(value), required: req.minWords });
    if (req.minItems && itemCount(value) < req.minItems)
      issues.push({ field, issue: "too_few_items", actual: itemCount(value), required: req.minItems });
  }
  return { valid: issues.length === 0, issues };
}

export async function expandThinFields(
  provider: LlmProvider, docType: string, data: Record<string, string>, issues: FieldIssue[]
): Promise<Record<string, string>> {
  if (issues.length === 0) return {};
  const reqs = DEPTH_REQUIREMENTS[docType] ?? {};
  const fieldsToExpand = issues.map((i) => {
    const req = reqs[i.field];
    const current = data[i.field] ?? "";
    return `"${i.field}": currently "${current.slice(0, 100)}..." — REQUIREMENT: ${req?.description ?? "expand"}${req?.minWords ? ` (min ${req.minWords} words)` : ""}`;
  }).join("\n");
  const { z } = await import("zod");
  const result = await provider.generateStructured({
    system: "You are an MQA academic quality auditor. Expand these thin fields to meet accreditation standards. Use MQA COPPA terminology.",
    prompt: `Expand these fields:\n\n${fieldsToExpand}\n\nReturn a JSON object with the improved field values.`,
    schema: z.record(z.string(), z.string()),
  });
  if (result.ok) return result.data;
  return {};
}
