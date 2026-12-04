# coursefile.ai Quality Improvement — Design Spec

**Date**: 2026-12-04
**Status**: Approved
**Branch**: feature/quality-improvement
**Scope**: Phase A (foundation) + Phase B (quality leap)

## Goal

Replace the single monolithic LLM call per document with a 3-pass architecture (extract → compute → analyze → validate) that produces MQA COPPA-compliant documents matching IUC standard depth and quality. All numeric fields computed in code, all analytical fields calibrated against a few-shot example with explicit depth requirements.

## Architecture Overview

```
Table 4 PDF
    │
    ▼
Pass 1: EXTRACT (GPT-4o, structured output mode)
    │  Pure factual extraction: course info, CLOs, PLOs,
    │  assessment structure, mark allocations, weekly topics
    │  Small focused schema (~40 keys), response_format: json_schema
    │
    ▼
COMPUTE (code, no LLM)
    │  Weighted mark matrices (a1_clo1 through a3_clo4)
    │  CLO percentage shares, coverage table data
    │  Assessment structure formula
    │  System fields: reportDate, sourceDocuments, semester
    │  Chart data for QuickChart
    │
    ▼
Pass 2: ANALYZE (GPT-4o, with few-shot example + extracted data)
    │  MBA1113 as golden example showing expected depth
    │  Explicit depth requirements per field (word counts, item counts)
    │  MQA COPPA terminology embedded in system prompt
    │  Generates: executive summary, key findings, interpretations,
    │  coverage analysis, per-CLO analysis, conclusion, CQI actions
    │
    ▼
Pass 3: VALIDATE (code checks + targeted LLM expansion)
    │  Code: verify no empty fields, sums correct, min depth met
    │  LLM: expand only the thin fields, not full regeneration
    │
    ▼
MERGE all data → flattenForTemplate → DOCX + Charts → PDF
```

This applies to all 7 document types. Each document gets its own extraction schema, compute functions, analysis prompt, and validation checklist.

## 1. Compute Layer — `src/lib/compute/`

Pure code, zero LLM calls. Every numeric value in the final document comes from here.

### File structure

| File | Responsibility |
|------|---------------|
| `src/lib/compute/index.ts` | Public API: `computeDocumentData(docType, extracted, metadata)` |
| `src/lib/compute/jsu.ts` | Mark matrices (a1_clo1–a3_clo4), CLO totals, shares, coverage table |
| `src/lib/compute/cqi.ts` | Class mean, pass rate, CLOs attained, attainment percentages |
| `src/lib/compute/table4.ts` | SLT breakdown (lecture/tutorial/practical/self-study hours) |
| `src/lib/compute/lesson-plan.ts` | Week-CLO coverage mapping for chart |
| `src/lib/compute/teaching-activities.ts` | Face-to-face/independent/assessment hours |
| `src/lib/compute/shared.ts` | System fields, assessment structure formula |

### Shared computations (every document)

```typescript
function computeSharedFields(extracted: any, metadata: { fileName: string; date: Date }): Record<string, string> {
  return {
    reportDate: metadata.date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }),
    sourceDocuments: metadata.fileName,
    semester: extracted.semester || "Current Semester",
    lecturer: extracted.lecturer || "",
    reportingBasis: "Approved lesson plan and complete assessment documents",
    assessmentStructure: extracted.assessments
      .map((a: any) => `${a.code} ${a.weight}%`)
      .join(' | '),
  };
}
```

### JSU computations

```typescript
function computeJsuData(extracted: any): Record<string, string | number> {
  // Build 4×4 weighted mark matrix from assessment CLO mappings
  const matrix: Record<string, number> = {};
  const cloTotals = [0, 0, 0, 0];

  for (const assessment of extracted.assessments) {
    const prefix = assessment.code.toLowerCase(); // a1, a2, a2p, a3
    for (let c = 1; c <= 4; c++) {
      const key = `${prefix}_clo${c}`;
      const marks = assessment.clo_mapping[`CLO${c}`] || 0;
      matrix[key] = marks;
      cloTotals[c - 1] += marks;
    }
  }

  const total = cloTotals.reduce((a, b) => a + b, 0) || 100;

  return {
    ...matrix,
    clo1_marks: cloTotals[0], clo1_share: `${Math.round(cloTotals[0] / total * 100)}%`,
    clo1_emphasis: cloTotals[0] >= 25 ? "Strong emphasis" : "Adequate emphasis",
    clo2_marks: cloTotals[1], clo2_share: `${Math.round(cloTotals[1] / total * 100)}%`,
    clo2_emphasis: cloTotals[1] >= 25 ? "Strong emphasis" : "Adequate emphasis",
    clo3_marks: cloTotals[2], clo3_share: `${Math.round(cloTotals[2] / total * 100)}%`,
    clo3_emphasis: cloTotals[2] >= 25 ? "Strong emphasis" : "Adequate emphasis",
    clo4_marks: cloTotals[3], clo4_share: `${Math.round(cloTotals[3] / total * 100)}%`,
    clo4_emphasis: cloTotals[3] >= 25 ? "Strong emphasis" : "Adequate emphasis",
    clo1_raw: String(extracted.assessments.reduce((s: number, a: any) => s + (a.clo_mapping['CLO1'] || 0) * (a.basis / a.weight), 0)),
    clo2_raw: String(extracted.assessments.reduce((s: number, a: any) => s + (a.clo_mapping['CLO2'] || 0) * (a.basis / a.weight), 0)),
    clo3_raw: String(extracted.assessments.reduce((s: number, a: any) => s + (a.clo_mapping['CLO3'] || 0) * (a.basis / a.weight), 0)),
    clo4_raw: String(extracted.assessments.reduce((s: number, a: any) => s + (a.clo_mapping['CLO4'] || 0) * (a.basis / a.weight), 0)),
  };
}
```

## 2. Few-Shot Examples — `src/lib/prompts/few-shot/`

Golden examples extracted from the IUC standard documents. Stored as JSON files, loaded at prompt-build time.

### Files

| File | Source | Purpose |
|------|--------|---------|
| `mba1113-jsu.json` | Standard JSU/CLO-PLO document (provided by user) | Few-shot for JSU analysis pass |
| `mba1113-cqi.json` | Standard CQI document | Few-shot for CQI analysis pass |
| `mba1113-lesson.json` | Standard Lesson Plan | Few-shot for Lesson Plan analysis pass |

Each JSON contains the exact field values from the standard document — the depth, terminology, and structure the LLM should match.

### How few-shot is injected

```
System prompt: "You are an MQA academic quality auditor..."

User prompt:
"Here is a PERFECT example output for MBA1113 Organisational Behaviour. 
Your output MUST match this depth and quality:

{few_shot_example}

Now generate the same quality analysis for the current course using 
the extracted data below:

{extracted_data}
{computed_data}

Field requirements:
{depth_requirements}"
```

## 3. Depth Requirements — `src/lib/prompts/depth-requirements.ts`

Per-field minimum word counts, item counts, and content descriptions embedded into the Pass 2 prompt.

### JSU fields

| Field | Min Words | Min Items | Description |
|-------|-----------|-----------|-------------|
| `executiveSummary` | 80 | — | 2 paragraphs: what this evaluates + overall conclusion with CLO mark totals |
| `keyFindings` | — | 6 | Bullet points: mapping completeness, assessment balance, strongest/weakest coverage, indirect gaps, A3 normalisation, source docs |
| `cloInterpretation` | 60 | — | CLO progression from conceptual to problem-solving, assessment design reflection |
| `coverageAnalysis` | 100 | — | Each CLO's marks and %, strong/adequate/weak, distribution defensibility, CQI recommendation |
| `clo{n}_interpretation` | 80 | — | 3 sentences: mark total + drivers, contributing assessments, CQI implication |
| `conclusion` | 120 | — | 3 paragraphs: suitability judgement, topic-assessment findings, CQI actions |
| `a{n}_mapping` | 40 | — | Per-assessment mapping with mark breakdowns and item descriptions |

### CQI fields

| Field | Min Words | Min Items | Description |
|-------|-----------|-----------|-------------|
| `cqiPriorities` | 80 | — | 3-4 priority areas with specific evidence |
| `rubricFindings` | 100 | — | Per-criterion analysis with attainment % and interpretation |
| `action{n}_finding` | 20 | — | Specific finding, not generic |
| `action{n}_action` | 20 | — | Specific action with owner and timeline |

### Lesson Plan fields

| Field | Min Words | Description |
|-------|-----------|-------------|
| `synopsis` | 80 | Course focus, key topics, skills developed, assessment approach |
| `brief{n}_purpose` | 40 | Assessment purpose, CLO connection, evaluation approach |
| `brief{n}_rubric{m}_excellent` | 10 | Specific descriptor, not "Excellent" |

## 4. Structured Output Mode

### LLM provider change

The existing `ChatRequest` interface in `src/lib/ai/types.ts` needs `response_format` added. The OpenRouter provider at `src/lib/ai/openrouter.ts` already sends `response_format: { type: "json_object" }` on line 112 — we extend it to support `json_schema` with a schema payload.

```typescript
// src/lib/ai/types.ts — extend existing ChatRequest
interface ChatRequest {
  system: string;
  messages: ChatTurn[];
  response_format?: {
    type: "json_schema";
    json_schema: {
      name: string;
      schema: Record<string, unknown>;
    };
  };
}
```

OpenRouter passes this through to the underlying model. For GPT-4o, this guarantees 99.9% schema compliance.

### Schema definitions — Zod to JSON Schema

Each document type gets extraction and analysis schemas defined with Zod:

| File | Schema | Keys |
|------|--------|------|
| `jsu-extract.ts` | courseCode, courseTitle, clos[], assessments[] with clo_mapping | ~40 |
| `jsu-analyze.ts` | executiveSummary, keyFindings, cloInterpretation, coverageAnalysis, clo interpretations, mapping descriptions, conclusion | ~25 |
| `cqi-extract.ts` | students[], clo attainments, action items | ~30 |
| `cqi-analyze.ts` | priorities, rubric findings, action descriptions | ~20 |
| `lesson-extract.ts` | weeks[], CLO data | ~25 |
| `lesson-analyze.ts` | synopsis, briefs with rubrics | Split across Pass 2 + 3 |
| `table4-extract.ts` | course info, CLOs, staff, SLT | ~30 |
| `teaching-extract.ts` | rationale, gaps, weekly activities | ~30 |

Schemas converted to JSON Schema via `zod-to-json-schema` for the `response_format` parameter.

## 5. MQA COPPA System Prompts — `src/lib/prompts/system-prompts.ts`

Role prompts with embedded MQA terminology per pass:

### Pass 1 (Extract)
```
You are a document analyst extracting structured data from a Malaysian 
university course information document (MQA Table 4). Extract ONLY 
factual information — do not interpret, analyze, or add content.
```

### Pass 2 (Analyze)
```
You are Dr. Ahmad, Deputy Dean of Quality Assurance at Innovative 
University College, preparing course file documents for MQA COPPA 
accreditation audit. Your analysis must demonstrate evidence-based 
Continuous Quality Improvement (CQI).

Your documents MUST use these terms (MQA auditors look for them):
- "Continuous Quality Improvement (CQI)"
- "Programme Learning Outcome (PLO)"
- "Course Learning Outcome (CLO)"
- "Malaysian Qualifications Framework (MQF)"
- "action plan" (in every conclusion)
- "stakeholder feedback" (in CQI recommendations)
- "evidence-based" (when describing analysis approach)

Before returning your response, verify:
- Each CLO interpretation has 3+ sentences
- keyFindings has 6+ items
- Conclusion has 3 paragraphs covering strengths/weaknesses/actions
- Every recommendation uses the phrase "action plan"
```

### Pass 3 (Validate)
```
Review this academic document data for completeness and quality. 
For any field that is empty, too short, or generic, provide an 
improved version that meets the minimum requirements.
```

## 6. Validation Layer — `src/lib/validate/`

### Code checks (instant, no LLM)

```typescript
function runCodeChecks(docType: string, data: Record<string, string>): ValidationResult {
  const issues: FieldIssue[] = [];
  
  // Check required fields are non-empty
  for (const [field, req] of Object.entries(DEPTH_REQUIREMENTS[docType])) {
    const value = data[field] || "";
    if (value === "") issues.push({ field, issue: "empty" });
    if (req.minWords && wordCount(value) < req.minWords) 
      issues.push({ field, issue: "too_short", actual: wordCount(value), required: req.minWords });
    if (req.minItems && itemCount(value) < req.minItems)
      issues.push({ field, issue: "too_few_items", actual: itemCount(value), required: req.minItems });
  }
  
  // Numeric validation for JSU
  if (docType === "jsu") {
    const total = num(data.clo1_marks) + num(data.clo2_marks) + num(data.clo3_marks) + num(data.clo4_marks);
    if (total !== 100) issues.push({ field: "clo_marks_total", issue: "sum_mismatch", actual: total, required: 100 });
  }
  
  return { valid: issues.length === 0, issues };
}
```

### LLM expansion (only for thin fields)

If code checks find fields below minimum depth, send ONLY those fields to the LLM:

```typescript
async function expandThinFields(
  provider: LlmProvider,
  thinFields: FieldIssue[],
  context: Record<string, string>,
): Promise<Record<string, string>> {
  // Build a focused prompt with just the thin fields and their requirements
  // Returns expanded versions of only those fields
  // Cost: ~$0.001 per validation (small prompt)
}
```

## 7. Template Cleanup

### lesson-plan-template.docx
- Remove `{assess5_*}` (5 placeholders)
- Remove `{brief5_*}` (27 placeholders)

### jsu-cloplo-template.docx
- Add coverage summary table (CLO | PLO | Raw Marks | Weighted Marks | Share | Interpretation)
- Add `{clo1_interpretation}` through `{clo4_interpretation}` subsection
- Fix Section 3a chart placeholder placement

### All templates
- Ensure `{semester}` and `{lecturer}` in header info tables

## Modified Handler Pipeline

The main change in `src/lib/whatsapp/handler.ts`:

```typescript
// Replace the current single-call loop with:
for (const task of docTypes) {
  await sendText(config, phone, `Generating: ${task.label}...`);
  
  // Pass 1: EXTRACT
  const extractSchema = getExtractSchema(task.docType);
  const extracted = await runPass1(provider, systemPrompts.extract, docContent, extractSchema);
  
  // COMPUTE
  const computed = computeDocumentData(task.docType, extracted, {
    fileName: input.document.fileName,
    date: new Date(),
  });
  
  // Pass 2: ANALYZE
  const fewShot = loadFewShotExample(task.docType);
  const depthReqs = getDepthRequirements(task.docType);
  const analyzeSchema = getAnalyzeSchema(task.docType);
  const analysis = await runPass2(provider, systemPrompts.analyze, extracted, computed, fewShot, depthReqs, analyzeSchema);
  
  // MERGE
  const merged = { ...flattenForTemplate(extracted), ...computed, ...flattenForTemplate(analysis) };
  
  // Pass 3: VALIDATE
  const validation = await validateDocument(task.docType, merged);
  const final = { ...merged, ...validation.fixes };
  
  // TEMPLATE FILL + CHARTS (unchanged)
  const docxBuffer = await generateDocxFromTemplate(templatePath, final, task.docType);
  // ... rest unchanged (PDF conversion, storage, WhatsApp send)
}
```

## New Files Summary

| File | Type |
|------|------|
| `src/lib/compute/index.ts` | new |
| `src/lib/compute/jsu.ts` | new |
| `src/lib/compute/cqi.ts` | new |
| `src/lib/compute/table4.ts` | new |
| `src/lib/compute/lesson-plan.ts` | new |
| `src/lib/compute/teaching-activities.ts` | new |
| `src/lib/compute/shared.ts` | new |
| `src/lib/prompts/schemas/jsu-extract.ts` | new |
| `src/lib/prompts/schemas/jsu-analyze.ts` | new |
| `src/lib/prompts/schemas/cqi-extract.ts` | new |
| `src/lib/prompts/schemas/cqi-analyze.ts` | new |
| `src/lib/prompts/schemas/lesson-extract.ts` | new |
| `src/lib/prompts/schemas/lesson-analyze.ts` | new |
| `src/lib/prompts/schemas/table4-extract.ts` | new |
| `src/lib/prompts/schemas/teaching-extract.ts` | new |
| `src/lib/prompts/few-shot/mba1113-jsu.json` | new |
| `src/lib/prompts/few-shot/mba1113-cqi.json` | new |
| `src/lib/prompts/few-shot/mba1113-lesson.json` | new |
| `src/lib/prompts/depth-requirements.ts` | new |
| `src/lib/prompts/system-prompts.ts` | new |
| `src/lib/validate/index.ts` | new |
| `scripts/patch-templates-v2.ts` | new |
| `src/lib/whatsapp/handler.ts` | modify |
| `src/lib/whatsapp/docx-generator.ts` | modify |
| `src/lib/ai/index.ts` | modify |
| `src/lib/whatsapp/templates/*.docx` | modify |

## What Does NOT Change

- Chart generation pipeline (`src/lib/charts/`) — already built, stays as-is
- WhatsApp integration (Evolution API) — unchanged
- Supabase storage — unchanged
- DOCX template engine (docxtemplater) — unchanged
- PDF conversion (LibreOffice) — unchanged
- Web UI export pipeline — unchanged

## Cost Impact

| Component | Current | New |
|-----------|---------|-----|
| LLM calls per document | 1-3 (unreliable) | 3 focused + 0-1 validation |
| Output quality | Thin, inconsistent | Matches IUC standard |
| Chart reliability | ~0% (LLM ignores data keys) | 100% (computed in code) |
| JSON parse failures | ~15% (prompt-only) | ~0.1% (structured output) |
| Cost per document | ~$0.03 | ~$0.05 (3 passes, but smaller each) |
| Generation time | ~30s | ~45s (3 passes, but parallel possible later) |
