# coursefile.ai Quality Improvement Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the monolithic single-LLM-call-per-document pipeline with a 3-pass architecture (extract → compute → analyze) that produces MQA COPPA-compliant documents matching IUC standard depth, with all numeric fields computed in code and analytical content calibrated against a few-shot example.

**Architecture:** Each document type gets: (1) an extraction Zod schema used with the existing `generateStructured<T>()` method for 99.9% schema compliance, (2) a compute layer that deterministically calculates all numeric fields, (3) an analysis pass with a few-shot MBA1113 example and explicit depth requirements, (4) a code-based validation that catches thin fields before template fill.

**Tech Stack:** TypeScript, Zod schemas, existing `generateStructured<T>()` on OpenRouter, vitest for testing. No new dependencies.

**Branch:** `feature/quality-improvement` (main untouched)

**Codebase context:**
- `generateStructured<T>(request)` already exists in `src/lib/ai/openrouter.ts` — uses `response_format: json_object` with Zod validation. We use this instead of `streamChat` for all passes.
- Handler pipeline is in `src/lib/whatsapp/handler.ts` (326 lines).
- JSON prompts are in `src/lib/whatsapp/docx-generator.ts` — the `getJsonPromptForDocType()` function and its Part 2/3 variants will be replaced by Zod schemas.
- Templates are in `src/lib/whatsapp/templates/*.docx`.
- Tests use vitest: `pnpm test`.

---

## File Structure

### New files

| File | Responsibility |
|------|---------------|
| `src/lib/compute/index.ts` | Public API: `computeDocumentData(docType, extracted, metadata)` |
| `src/lib/compute/shared.ts` | System fields: reportDate, sourceDocuments, assessmentStructure |
| `src/lib/compute/jsu.ts` | JSU: weighted mark matrix, CLO totals/shares/emphasis, coverage table |
| `src/lib/compute/cqi.ts` | CQI: class mean, pass rate, CLOs attained |
| `src/lib/compute/table4.ts` | Table 4: SLT hour breakdown |
| `src/lib/compute/lesson-plan.ts` | Lesson plan: week-CLO coverage for chart |
| `src/lib/compute/teaching-activities.ts` | Teaching activities: SLT hours |
| `src/lib/compute/__tests__/jsu.test.ts` | Tests for JSU computations |
| `src/lib/compute/__tests__/shared.test.ts` | Tests for shared computations |
| `src/lib/prompts/schemas.ts` | All Zod extraction schemas (one per doc type) |
| `src/lib/prompts/analysis-prompts.ts` | Analysis pass prompts with depth requirements per doc type |
| `src/lib/prompts/system-prompts.ts` | MQA COPPA role prompts per pass |
| `src/lib/prompts/few-shot/mba1113-jsu.json` | Golden example: JSU analysis output |
| `src/lib/prompts/few-shot/mba1113-lesson.json` | Golden example: Lesson Plan analysis |
| `src/lib/prompts/few-shot/mba1113-cqi.json` | Golden example: CQI analysis |
| `src/lib/validate/index.ts` | Validation: code checks + thin-field expansion |
| `src/lib/validate/__tests__/index.test.ts` | Validation tests |
| `src/lib/pipeline/index.ts` | 3-pass pipeline orchestrator: extract → compute → analyze → validate → merge |
| `src/lib/pipeline/__tests__/pipeline.test.ts` | Pipeline integration tests |
| `scripts/patch-templates-v2.ts` | Template cleanup: remove Brief 5, add coverage table |

### Modified files

| File | Changes |
|------|---------|
| `src/lib/whatsapp/handler.ts` | Replace single-call loop with pipeline call |
| `src/lib/whatsapp/docx-generator.ts` | Remove `getJsonPromptForDocType()` and Part 2/3 functions (replaced by schemas) |
| `src/lib/whatsapp/templates/jsu-cloplo-template.docx` | Add coverage table, CLO interpretations |
| `src/lib/whatsapp/templates/lesson-plan-template.docx` | Remove Brief 5 slots |

---

### Task 1: Compute layer — shared fields

**Files:**
- Create: `src/lib/compute/shared.ts`
- Create: `src/lib/compute/index.ts`
- Create: `src/lib/compute/__tests__/shared.test.ts`

- [ ] **Step 1: Write tests for shared computations**

```typescript
// src/lib/compute/__tests__/shared.test.ts
import { describe, it, expect } from "vitest";
import { computeSharedFields } from "../shared";

describe("computeSharedFields", () => {
  const metadata = { fileName: "TABLE 4_1123.pdf", date: new Date("2026-12-04") };

  it("generates reportDate in human-readable format", () => {
    const result = computeSharedFields({}, metadata);
    expect(result.reportDate).toBe("4 December 2026");
  });

  it("uses input filename as sourceDocuments", () => {
    const result = computeSharedFields({}, metadata);
    expect(result.sourceDocuments).toBe("TABLE 4_1123.pdf");
  });

  it("computes assessmentStructure from assessments array", () => {
    const extracted = {
      assessments: [
        { code: "A1", weight: 20 },
        { code: "A2", weight: 20 },
        { code: "A2P", weight: 20 },
        { code: "A3", weight: 40 },
      ],
    };
    const result = computeSharedFields(extracted, metadata);
    expect(result.assessmentStructure).toBe("A1 20% | A2 20% | A2P 20% | A3 40%");
  });

  it("sets reportingBasis constant", () => {
    const result = computeSharedFields({}, metadata);
    expect(result.reportingBasis).toBe("Approved lesson plan and complete assessment documents");
  });

  it("passes through semester and lecturer if present", () => {
    const extracted = { semester: "Semester 1 2026/2027", lecturer: "Dr. Ahmad" };
    const result = computeSharedFields(extracted, metadata);
    expect(result.semester).toBe("Semester 1 2026/2027");
    expect(result.lecturer).toBe("Dr. Ahmad");
  });

  it("defaults semester to empty string if missing", () => {
    const result = computeSharedFields({}, metadata);
    expect(result.semester).toBe("");
    expect(result.lecturer).toBe("");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd /tmp/coppa-explore && pnpm test -- src/lib/compute/__tests__/shared.test.ts
```

- [ ] **Step 3: Implement shared.ts**

```typescript
// src/lib/compute/shared.ts
export interface ComputeMetadata {
  fileName: string;
  date: Date;
}

export function computeSharedFields(
  extracted: Record<string, unknown>,
  metadata: ComputeMetadata,
): Record<string, string> {
  const assessments = (extracted.assessments as Array<{ code: string; weight: number }>) ?? [];
  const assessmentStructure = assessments.length > 0
    ? assessments.map((a) => `${a.code} ${a.weight}%`).join(" | ")
    : "";

  return {
    reportDate: metadata.date.toLocaleDateString("en-GB", {
      day: "numeric",
      month: "long",
      year: "numeric",
    }),
    sourceDocuments: metadata.fileName,
    reportingBasis: "Approved lesson plan and complete assessment documents",
    assessmentStructure,
    semester: String(extracted.semester ?? ""),
    lecturer: String(extracted.lecturer ?? ""),
  };
}
```

- [ ] **Step 4: Create index.ts (public API)**

```typescript
// src/lib/compute/index.ts
export { computeSharedFields, type ComputeMetadata } from "./shared";
```

- [ ] **Step 5: Run tests, verify pass**

```bash
pnpm test -- src/lib/compute/__tests__/shared.test.ts
```

- [ ] **Step 6: Commit**

```bash
git add src/lib/compute/
git commit -m "feat: add compute layer with shared fields (reportDate, sourceDocuments, assessmentStructure)"
```

---

### Task 2: Compute layer — JSU calculations

**Files:**
- Create: `src/lib/compute/jsu.ts`
- Create: `src/lib/compute/__tests__/jsu.test.ts`
- Modify: `src/lib/compute/index.ts`

- [ ] **Step 1: Write tests**

```typescript
// src/lib/compute/__tests__/jsu.test.ts
import { describe, it, expect } from "vitest";
import { computeJsuData } from "../jsu";

const sampleExtracted = {
  assessments: [
    { code: "A1", component: "Assignment", weight: 20, basis: 20, items: 5, clo_mapping: { CLO1: 12, CLO2: 8 } },
    { code: "A2", component: "Case Study", weight: 20, basis: 20, items: 4, clo_mapping: { CLO3: 8, CLO4: 12 } },
    { code: "A2P", component: "Presentation", weight: 20, basis: 20, items: 7, clo_mapping: { CLO1: 20 } },
    { code: "A3", component: "Final", weight: 40, basis: 200, items: 16, clo_mapping: { CLO2: 10, CLO3: 14, CLO4: 16 } },
  ],
};

describe("computeJsuData", () => {
  it("computes weighted mark matrix", () => {
    const result = computeJsuData(sampleExtracted);
    expect(result.a1_clo1).toBe("12");
    expect(result.a1_clo2).toBe("8");
    expect(result.a1_clo3).toBe("0");
    expect(result.a2_clo3).toBe("8");
    expect(result.a2p_clo1).toBe("20");
    expect(result.a3_clo4).toBe("16");
  });

  it("computes CLO totals", () => {
    const result = computeJsuData(sampleExtracted);
    expect(result.clo1_marks).toBe("32");
    expect(result.clo2_marks).toBe("18");
    expect(result.clo3_marks).toBe("22");
    expect(result.clo4_marks).toBe("28");
  });

  it("computes CLO shares that sum to 100", () => {
    const result = computeJsuData(sampleExtracted);
    expect(result.clo1_share).toBe("32%");
    expect(result.clo2_share).toBe("18%");
  });

  it("assigns emphasis labels", () => {
    const result = computeJsuData(sampleExtracted);
    expect(result.clo1_emphasis).toBe("Strong emphasis");
    expect(result.clo2_emphasis).toBe("Adequate emphasis");
  });

  it("marks total sums to 100", () => {
    const result = computeJsuData(sampleExtracted);
    const total = Number(result.clo1_marks) + Number(result.clo2_marks) +
                  Number(result.clo3_marks) + Number(result.clo4_marks);
    expect(total).toBe(100);
  });
});
```

- [ ] **Step 2: Implement jsu.ts**

```typescript
// src/lib/compute/jsu.ts
interface Assessment {
  code: string;
  component: string;
  weight: number;
  basis: number;
  items: number;
  clo_mapping: Record<string, number>;
}

export function computeJsuData(extracted: Record<string, unknown>): Record<string, string> {
  const assessments = (extracted.assessments as Assessment[]) ?? [];
  const result: Record<string, string> = {};
  const cloCount = 4;
  const cloTotals: number[] = Array(cloCount).fill(0);

  // Build 4×N weighted mark matrix
  for (const assessment of assessments) {
    const prefix = assessment.code.toLowerCase();
    for (let c = 1; c <= cloCount; c++) {
      const marks = assessment.clo_mapping[`CLO${c}`] ?? 0;
      result[`${prefix}_clo${c}`] = String(marks);
      cloTotals[c - 1] += marks;
    }
  }

  const total = cloTotals.reduce((a, b) => a + b, 0) || 100;

  for (let c = 1; c <= cloCount; c++) {
    const marks = cloTotals[c - 1];
    const share = Math.round((marks / total) * 100);
    const equalShare = Math.round(total / cloCount);
    result[`clo${c}_marks`] = String(marks);
    result[`clo${c}_share`] = `${share}%`;
    result[`clo${c}_emphasis`] = marks >= equalShare ? "Strong emphasis" : "Adequate emphasis";
    result[`clo${c}_raw`] = String(marks); // raw = weighted for now
  }

  return result;
}
```

- [ ] **Step 3: Update index.ts**

```typescript
// src/lib/compute/index.ts
export { computeSharedFields, type ComputeMetadata } from "./shared";
export { computeJsuData } from "./jsu";
```

- [ ] **Step 4: Run tests**

```bash
pnpm test -- src/lib/compute/
```

- [ ] **Step 5: Commit**

```bash
git add src/lib/compute/
git commit -m "feat: add JSU compute layer (mark matrix, CLO totals, shares, emphasis)"
```

---

### Task 3: Compute layer — remaining doc types

**Files:**
- Create: `src/lib/compute/cqi.ts`
- Create: `src/lib/compute/table4.ts`
- Create: `src/lib/compute/lesson-plan.ts`
- Create: `src/lib/compute/teaching-activities.ts`
- Modify: `src/lib/compute/index.ts`

- [ ] **Step 1: Create cqi.ts**

```typescript
// src/lib/compute/cqi.ts
interface Student {
  name: string;
  a1: number;
  a2: number;
  a2p: number;
  a3: number;
  total: number;
}

export function computeCqiData(extracted: Record<string, unknown>): Record<string, string> {
  const students = (extracted.students as Student[]) ?? [];
  if (students.length === 0) return {};

  const totals = students.map((s) => s.total);
  const mean = totals.reduce((a, b) => a + b, 0) / totals.length;
  const passing = totals.filter((t) => t >= 50).length;

  const cloAttainments = (extracted.clo_attainments as Array<{ id: string; attainment: number }>) ?? [];
  const attained = cloAttainments.filter((c) => c.attainment >= 65).length;

  return {
    classMean: `${mean.toFixed(1)}%`,
    passRate: `${Math.round((passing / students.length) * 100)}%`,
    studentCount: String(students.length),
    closAttained: String(attained),
  };
}
```

- [ ] **Step 2: Create table4.ts**

```typescript
// src/lib/compute/table4.ts
export function computeTable4Data(extracted: Record<string, unknown>): Record<string, string> {
  const creditValue = Number(extracted.creditValue ?? 3);
  const totalSLT = creditValue * 40; // MQF: 1 credit = 40 SLT hours
  const lectureHours = creditValue * 14;
  const tutorialHours = Math.round(creditValue * 14 * 0.5);
  const practicalHours = Number(extracted.practicalHours ?? 0);
  const selfStudyHours = totalSLT - lectureHours - tutorialHours - practicalHours;

  return {
    lecture_hours: String(lectureHours),
    tutorial_hours: String(tutorialHours),
    practical_hours: String(practicalHours),
    self_study_hours: String(selfStudyHours),
    sltDistribution: `Lecture: ${lectureHours}h, Tutorial: ${tutorialHours}h, Self-study: ${selfStudyHours}h. Total: ${totalSLT}h (${creditValue} credits × 40 SLT).`,
  };
}
```

- [ ] **Step 3: Create lesson-plan.ts**

```typescript
// src/lib/compute/lesson-plan.ts
export function computeLessonPlanData(extracted: Record<string, unknown>): Record<string, string> {
  const weeks = (extracted.weeks as Array<{ topic: string; clo: string }>) ?? [];
  const result: Record<string, string> = {};

  for (let w = 0; w < weeks.length; w++) {
    result[`week${w + 1}_clo`] = weeks[w]?.clo ?? "";
  }

  return result;
}
```

- [ ] **Step 4: Create teaching-activities.ts**

```typescript
// src/lib/compute/teaching-activities.ts
export function computeTeachingActivitiesData(extracted: Record<string, unknown>): Record<string, string> {
  const creditValue = Number(extracted.creditValue ?? 3);
  const totalSLT = creditValue * 40;
  const faceToFace = creditValue * 14;
  const assessment = Math.round(totalSLT * 0.1);
  const independent = totalSLT - faceToFace - assessment;

  return {
    face_to_face_hours: String(faceToFace),
    independent_hours: String(independent),
    assessment_hours: String(assessment),
  };
}
```

- [ ] **Step 5: Update index.ts with dispatcher**

```typescript
// src/lib/compute/index.ts
import { computeSharedFields, type ComputeMetadata } from "./shared";
import { computeJsuData } from "./jsu";
import { computeCqiData } from "./cqi";
import { computeTable4Data } from "./table4";
import { computeLessonPlanData } from "./lesson-plan";
import { computeTeachingActivitiesData } from "./teaching-activities";

export type { ComputeMetadata } from "./shared";

export function computeDocumentData(
  docType: string,
  extracted: Record<string, unknown>,
  metadata: ComputeMetadata,
): Record<string, string> {
  const shared = computeSharedFields(extracted, metadata);

  const specific: Record<string, string> = (() => {
    switch (docType) {
      case "jsu": return computeJsuData(extracted);
      case "cqi": return computeCqiData(extracted);
      case "table4": return computeTable4Data(extracted);
      case "lesson_plan": return computeLessonPlanData(extracted);
      case "teaching_activities": return computeTeachingActivitiesData(extracted);
      default: return {};
    }
  })();

  return { ...shared, ...specific };
}
```

- [ ] **Step 6: Run tests, commit**

```bash
pnpm test -- src/lib/compute/
git add src/lib/compute/
git commit -m "feat: add compute layers for CQI, Table 4, Lesson Plan, Teaching Activities"
```

---

### Task 4: Extraction schemas (Zod)

**Files:**
- Create: `src/lib/prompts/schemas.ts`

- [ ] **Step 1: Create all extraction schemas**

```typescript
// src/lib/prompts/schemas.ts
import { z } from "zod";

// ── JSU/CLO-PLO extraction ──────────────────────────────────────────
export const jsuExtractSchema = z.object({
  courseCode: z.string(),
  courseTitle: z.string(),
  semester: z.string().optional().default(""),
  lecturer: z.string().optional().default(""),
  clos: z.array(z.object({
    id: z.string(),
    statement: z.string(),
    bloom: z.string(),
    plo: z.string(),
    coverage: z.string(),
  })).min(2).max(8),
  assessments: z.array(z.object({
    code: z.string(),
    component: z.string(),
    weight: z.number(),
    basis: z.number(),
    items: z.number(),
    allocation: z.string().optional().default(""),
    clo_mapping: z.record(z.string(), z.number()),
  })),
});
export type JsuExtract = z.infer<typeof jsuExtractSchema>;

// ── Table 4 extraction ──────────────────────────────────────────────
export const table4ExtractSchema = z.object({
  courseCode: z.string(),
  courseTitle: z.string(),
  courseName: z.string().optional(),
  classification: z.string().optional().default("Major (core)"),
  synopsis: z.string(),
  semester: z.string().optional().default(""),
  yearOffered: z.string().optional().default(""),
  creditValue: z.number(),
  prerequisite: z.string().optional().default("None"),
  staff: z.array(z.string()).optional().default([]),
  clos: z.array(z.object({
    id: z.string(),
    statement: z.string(),
    plo: z.string(),
    teaching: z.string().optional().default(""),
    assessment: z.string().optional().default(""),
  })),
  skills: z.array(z.string()).optional().default([]),
  references: z.string().optional().default(""),
  practicalHours: z.number().optional().default(0),
});
export type Table4Extract = z.infer<typeof table4ExtractSchema>;

// ── Lesson Plan extraction ──────────────────────────────────────────
export const lessonPlanExtractSchema = z.object({
  courseCode: z.string(),
  courseTitle: z.string(),
  creditValue: z.number().optional().default(3),
  prerequisite: z.string().optional().default("None"),
  clos: z.array(z.object({
    id: z.string(),
    statement: z.string(),
    plo: z.string(),
    methods: z.string().optional().default(""),
  })),
  weeks: z.array(z.object({
    week: z.number(),
    topic: z.string(),
    clo: z.string(),
    activities: z.string(),
    preparation: z.string().optional().default(""),
    milestone: z.string().optional().default(""),
  })).min(14).max(16),
  assessments: z.array(z.object({
    name: z.string(),
    weight: z.string(),
    submission: z.string(),
    clo: z.string(),
    mode: z.string(),
  })),
});
export type LessonPlanExtract = z.infer<typeof lessonPlanExtractSchema>;

// ── CQI extraction ──────────────────────────────────────────────────
export const cqiExtractSchema = z.object({
  courseCode: z.string(),
  courseTitle: z.string(),
  clos: z.array(z.object({
    id: z.string(),
    statement: z.string(),
    plo: z.string(),
  })),
  assessments: z.array(z.object({
    code: z.string(),
    component: z.string(),
    weight: z.number(),
  })),
  students: z.array(z.object({
    name: z.string(),
    a1: z.number(),
    a2: z.number(),
    a2p: z.number(),
    a3: z.number(),
    total: z.number(),
  })).min(3).max(50),
  clo_attainments: z.array(z.object({
    id: z.string(),
    plo: z.string(),
    attainment: z.number(),
  })),
});
export type CqiExtract = z.infer<typeof cqiExtractSchema>;

// ── Teaching Activities extraction ──────────────────────────────────
export const teachingActivitiesExtractSchema = z.object({
  courseCode: z.string(),
  courseTitle: z.string(),
  creditValue: z.number().optional().default(3),
  programme: z.string().optional().default("Master of Business Administration (MBA)"),
  clos: z.array(z.object({
    id: z.string(),
    outcome: z.string(),
    plo: z.string(),
    implication: z.string().optional().default(""),
  })),
  gaps: z.array(z.object({
    area: z.string(),
    observation: z.string(),
    improvement: z.string(),
  })).optional().default([]),
});
export type TeachingActivitiesExtract = z.infer<typeof teachingActivitiesExtractSchema>;

// ── CAP extraction (minimal — template is pre-formatted) ────────────
export const capExtractSchema = z.object({
  courseCode: z.string(),
  courseTitle: z.string(),
});
export type CapExtract = z.infer<typeof capExtractSchema>;

// ── Teaching Notes extraction ───────────────────────────────────────
export const teachingNotesExtractSchema = z.object({
  courseCode: z.string(),
  courseTitle: z.string(),
  weeks: z.array(z.object({
    title: z.string(),
    objectives: z.string(),
    concepts: z.string(),
    activities: z.string(),
    questions: z.string().optional().default(""),
    references: z.string().optional().default(""),
  })).min(14).max(16),
});
export type TeachingNotesExtract = z.infer<typeof teachingNotesExtractSchema>;

// ── Schema registry ─────────────────────────────────────────────────
export function getExtractSchema(docType: string): z.ZodType<unknown> | null {
  switch (docType) {
    case "jsu": return jsuExtractSchema;
    case "table4": return table4ExtractSchema;
    case "lesson_plan": return lessonPlanExtractSchema;
    case "cqi": return cqiExtractSchema;
    case "teaching_activities": return teachingActivitiesExtractSchema;
    case "cap": return capExtractSchema;
    case "teaching_notes": return teachingNotesExtractSchema;
    default: return null;
  }
}
```

- [ ] **Step 2: Commit**

```bash
git add src/lib/prompts/schemas.ts
git commit -m "feat: add Zod extraction schemas for all 7 document types"
```

---

### Task 5: System prompts + analysis prompts with depth requirements

**Files:**
- Create: `src/lib/prompts/system-prompts.ts`
- Create: `src/lib/prompts/analysis-prompts.ts`

- [ ] **Step 1: Create system prompts**

```typescript
// src/lib/prompts/system-prompts.ts

export const EXTRACT_SYSTEM_PROMPT = `You are a document analyst extracting structured data from a Malaysian university course information document (MQA Table 4). Extract ONLY factual information present in the document — do not interpret, analyze, invent, or add content. If a field is not found in the document, use an empty string or 0 for numbers.`;

export const ANALYZE_SYSTEM_PROMPT = `You are Dr. Ahmad, Deputy Dean of Quality Assurance at Innovative University College (IUC), preparing course file documents for MQA COPPA accreditation audit. Your analysis must demonstrate evidence-based Continuous Quality Improvement (CQI).

Your documents MUST use these terms (MQA auditors look for them):
- "Continuous Quality Improvement (CQI)"
- "Programme Learning Outcome (PLO)"
- "Course Learning Outcome (CLO)"
- "Malaysian Qualifications Framework (MQF)"
- "action plan" (in every conclusion)
- "stakeholder feedback" (in CQI recommendations)
- "evidence-based" (when describing analysis approach)

Write in formal academic English appropriate for accreditation documentation. Be specific with numbers, percentages, and mark allocations — never use vague language like "adequate" without supporting data.`;

export const VALIDATE_SYSTEM_PROMPT = `Review this academic document data for completeness and quality. For any field that is empty, too short, or generic, provide an improved version that meets the minimum requirements specified. Return ONLY the fields that need improvement as a JSON object.`;
```

- [ ] **Step 2: Create analysis prompts with depth requirements**

```typescript
// src/lib/prompts/analysis-prompts.ts
import { readFileSync } from "node:fs";
import { join } from "node:path";

interface FieldRequirement {
  minWords?: number;
  minItems?: number;
  description: string;
}

const JSU_DEPTH: Record<string, FieldRequirement> = {
  executiveSummary: {
    minWords: 80,
    description: "2 paragraphs: (1) what this report evaluates and methodology, (2) overall conclusion with specific mark totals per CLO and whether distribution is defensible",
  },
  keyFindings: {
    minItems: 6,
    description: "6 bullet points covering: (1) CLO mapping completeness, (2) assessment balance by component, (3) strongest topic coverage weeks, (4) weakest topic coverage, (5) indirect assessment gaps, (6) A3 normalisation note",
  },
  cloInterpretation: {
    minWords: 60,
    description: "paragraph explaining CLO progression from conceptual application (CLO1) through problem-solving (CLO4), and how assessment design reflects increasing cognitive complexity",
  },
  coverageAnalysis: {
    minWords: 100,
    description: "paragraph stating each CLO's weighted marks and percentage share, which CLOs have strong/adequate emphasis, whether the distribution is defensible, and specific CQI recommendation for any CLO below equal share",
  },
  conclusion: {
    minWords: 120,
    description: "3 paragraphs: (1) overall assessment suitability judgement, (2) topic-assessment integration findings, (3) specific CQI action plan items",
  },
};

const CQI_DEPTH: Record<string, FieldRequirement> = {
  cqiPriorities: {
    minWords: 80,
    description: "paragraph identifying 3-4 priority areas for improvement with specific evidence from student performance data",
  },
  rubricFindings: {
    minWords: 100,
    description: "per-criterion analysis with attainment percentages and interpretation of strengths and weaknesses",
  },
};

const LESSON_DEPTH: Record<string, FieldRequirement> = {
  synopsis: {
    minWords: 80,
    description: "paragraph covering: course focus areas, key topics (financial statement analysis, budgeting, etc.), skills students develop, and assessment approach",
  },
};

export const DEPTH_REQUIREMENTS: Record<string, Record<string, FieldRequirement>> = {
  jsu: JSU_DEPTH,
  cqi: CQI_DEPTH,
  lesson_plan: LESSON_DEPTH,
};

function formatDepthRequirements(docType: string): string {
  const reqs = DEPTH_REQUIREMENTS[docType];
  if (!reqs) return "";
  return Object.entries(reqs)
    .map(([field, req]) => {
      let line = `- "${field}": ${req.description}`;
      if (req.minWords) line += ` (minimum ${req.minWords} words)`;
      if (req.minItems) line += ` (minimum ${req.minItems} items)`;
      return line;
    })
    .join("\n");
}

function loadFewShotExample(docType: string): string {
  const fileMap: Record<string, string> = {
    jsu: "mba1113-jsu.json",
    cqi: "mba1113-cqi.json",
    lesson_plan: "mba1113-lesson.json",
  };
  const file = fileMap[docType];
  if (!file) return "";
  try {
    const path = join(process.cwd(), "src/lib/prompts/few-shot", file);
    return readFileSync(path, "utf-8");
  } catch {
    return "";
  }
}

export function buildAnalysisPrompt(
  docType: string,
  extractedData: string,
  computedData: string,
): string {
  const fewShot = loadFewShotExample(docType);
  const depthReqs = formatDepthRequirements(docType);

  let prompt = `Based on the extracted course data and computed values below, generate the analytical content for this document.\n\n`;
  prompt += `EXTRACTED DATA:\n${extractedData}\n\n`;
  prompt += `COMPUTED VALUES:\n${computedData}\n\n`;

  if (fewShot) {
    prompt += `EXAMPLE OF PERFECT OUTPUT (for a different course — match this depth and quality):\n${fewShot}\n\n`;
  }

  if (depthReqs) {
    prompt += `FIELD REQUIREMENTS (you MUST meet these minimums):\n${depthReqs}\n\n`;
  }

  prompt += `Before returning your response, verify:\n`;
  prompt += `- Every field meets its minimum word/item count\n`;
  prompt += `- All percentages reference specific numbers from the computed data\n`;
  prompt += `- The conclusion contains the phrase "action plan"\n`;
  prompt += `- MQA terminology (CQI, PLO, CLO, MQF) is used throughout\n`;

  return prompt;
}

export { type FieldRequirement };
```

- [ ] **Step 3: Commit**

```bash
git add src/lib/prompts/system-prompts.ts src/lib/prompts/analysis-prompts.ts
git commit -m "feat: add MQA COPPA system prompts and analysis prompts with depth requirements"
```

---

### Task 6: Few-shot examples

**Files:**
- Create: `src/lib/prompts/few-shot/mba1113-jsu.json`
- Create: `src/lib/prompts/few-shot/mba1113-cqi.json`
- Create: `src/lib/prompts/few-shot/mba1113-lesson.json`

- [ ] **Step 1: Create JSU few-shot example (from the IUC standard)**

Extract the key analytical fields from the standard MBA1113 JSU document (pages 3-9 of the PDF we read earlier) into JSON format. This is the golden example.

```json
{
  "executiveSummary": "This report evaluates the alignment of MBA1113 Organisational Behaviour assessments with the approved course learning outcomes (CLOs), programme learning outcome references (PLOs), and the weekly lesson plan. The analysis covers the individual assignment (A1), written group case study (A2), presentation (A2P), and final assessment (A3). Each item is assigned one primary CLO for CQI calculations, with secondary CLOs retained where an item is integrative.\n\nOverall conclusion: The assessment design provides broad coverage of all four CLOs and totals 100 course marks. CLO1 receives the strongest emphasis at 32 marks, followed by CLO4 at 28, CLO3 at 22, and CLO2 at 18. The distribution is defensible, but CLO2 warrants review because its direct primary-CLO contribution is below the 25-mark equal-share reference.",
  "keyFindings": "All 32 mapped assessment items have a primary CLO and PLO reference, supporting traceable CQI calculations.\nThe assessment structure is balanced by component: A1 20%, A2 20%, A2P 20%, and A3 40%.\nTopic coverage is strongest for Week 8 (power, politics, culture and conflict), Week 4 (team dynamics), and Week 13 (organisational change and stress management).\nDirect coverage is weakest for Week 1 introductory concepts and Week 10 organisational processes and structure.\nSome subtopics are only indirectly assessed, particularly decision-making, negotiation, diversity/equity/inclusion, and technology-related OB issues.\nA3 uses four optional 50-mark cases. For the complete JSU blueprint, the 200-mark option pool is normalised to the 40 course marks; individual students still answer two cases for a 100-mark raw score.",
  "cloInterpretation": "The mapping progresses from conceptual application in CLO1 to ethical and professional practice in CLO2, leadership analysis in CLO3, and problem-solving recommendations in CLO4. The assessment design consequently needs to demonstrate both conceptual accuracy and higher-level judgement. The final assessment and written case study provide most of the evaluative and recommendation evidence, while the presentation consolidates applied understanding.",
  "coverageAnalysis": "CLO1 receives 32 weighted marks (32%), driven primarily by A1 and A2P. This represents strong emphasis on applied OB theory and concepts. CLO2 receives 18 marks (18%), the lowest share and below the 25-mark equal-share reference. Evidence is concentrated in selected A1 and A3 questions. CLO3 receives 22 marks (22%), representing adequate leadership and strategic-analysis evidence mainly through A2 and A3. CLO4 receives 28 marks (28%), reflecting strong problem-solving and recommendation coverage across A2 and A3. The distribution does not indicate a critical misalignment. However, future assessment revision should consider moving approximately 4-7 marks of direct evidence toward CLO2.",
  "conclusion": "MBA1113 Organisational Behaviour has a coherent assessment structure with clear opportunities for applied analysis, leadership evaluation, and organisational problem solving. The item-level mapping demonstrates that all four CLOs and their corresponding PLO references are represented. The strongest primary-CLO coverage is found in CLO1 and CLO4, while CLO2 receives the lightest emphasis.\n\nThe lesson-topic analysis confirms strong integration of team dynamics, leadership, culture, conflict, organisational change and stress management. The principal CQI opportunities are to strengthen direct evidence for organisational structure, decision-making, and negotiation, and contemporary issues such as DEI and technology.\n\nFinal judgement: the current assessment package is suitable for use subject to formal moderation of the formulated A2 and A2P item marks. The mapping and topic-coverage record should be retained as the baseline for the next CQI cycle."
}
```

- [ ] **Step 2: Create CQI few-shot example**

```json
{
  "cqiPriorities": "Three priority areas emerge from the assessment analysis. First, CLO2 (ethical and professional practice) shows the lowest attainment rate at 68.5%, barely above the 65% benchmark. The evidence is concentrated in A1 and A3 questions related to values, motivation, and wellbeing — suggesting insufficient direct assessment of professional ethics. Second, the gap between top-performing and bottom-performing students widens significantly in A3 (final assessment), with a standard deviation of 12.3 marks compared to 3.1 for A1. Third, the absence of direct assessment items for contemporary OB issues (DEI, technology, remote work) represents a curriculum gap that should be addressed through updated case studies.",
  "rubricFindings": "Understanding criterion (A1): 82.4% attainment across all students. Students demonstrate strong comprehension of foundational OB theories. The weakest performance is on application-level questions requiring transfer to novel workplace scenarios.\nApplication criterion (A2/A2P): 74.1% attainment. Group case studies show adequate theory application but inconsistent depth in root-cause analysis. Presentations demonstrate surface-level engagement with theory-practice links.\nEvidence criterion (A3): 71.8% attainment. Final assessment responses show strong knowledge recall but weaker evaluative reasoning. Students tend to describe rather than critically assess organisational phenomena.",
  "conclusion": "The MBA1113 course demonstrates satisfactory overall achievement against CLO benchmarks, with all four CLOs meeting the 65% attainment threshold. The class mean of 78.5% and 96% pass rate indicate effective teaching and assessment alignment. However, the CQI action plan should prioritise: (1) strengthening CLO2 assessment through explicit ethical practice criteria in A1 rubrics, (2) reducing A3 performance variance through scaffolded case study preparation in Weeks 10-12, and (3) incorporating stakeholder feedback from industry advisory panel on contemporary OB competencies."
}
```

- [ ] **Step 3: Create Lesson Plan few-shot example**

```json
{
  "synopsis": "MBA1113 Organisational Behaviour is a 3-credit course designed to equip MBA students with the analytical skills and conceptual frameworks necessary for understanding and managing individual and group behaviour in organisational settings. The course covers foundational OB theories, personality and values, team dynamics, communication and motivation, leadership and power, organisational culture and change, and contemporary issues including stress management and ethical practice. Students develop competencies through interactive lectures, case study analysis, group presentations, and a comprehensive final assessment. The assessment structure uses 60% continuous assessment (A1 individual assignment, A2 group case study, A2P group presentation) and 40% final assessment."
}
```

- [ ] **Step 4: Commit**

```bash
mkdir -p src/lib/prompts/few-shot
git add src/lib/prompts/
git commit -m "feat: add MBA1113 few-shot examples for JSU, CQI, and Lesson Plan"
```

---

### Task 7: Validation layer

**Files:**
- Create: `src/lib/validate/index.ts`
- Create: `src/lib/validate/__tests__/index.test.ts`

- [ ] **Step 1: Write validation tests**

```typescript
// src/lib/validate/__tests__/index.test.ts
import { describe, it, expect } from "vitest";
import { runCodeChecks } from "../index";

describe("runCodeChecks", () => {
  it("flags empty required fields", () => {
    const result = runCodeChecks("jsu", { executiveSummary: "", keyFindings: "" });
    expect(result.valid).toBe(false);
    expect(result.issues.some((i) => i.field === "executiveSummary" && i.issue === "empty")).toBe(true);
  });

  it("flags fields below min word count", () => {
    const result = runCodeChecks("jsu", { executiveSummary: "Too short.", keyFindings: "a\nb\nc\nd\ne\nf" });
    expect(result.issues.some((i) => i.field === "executiveSummary" && i.issue === "too_short")).toBe(true);
  });

  it("flags keyFindings with fewer than 6 items", () => {
    const result = runCodeChecks("jsu", { executiveSummary: "a ".repeat(80), keyFindings: "one\ntwo\nthree" });
    expect(result.issues.some((i) => i.field === "keyFindings" && i.issue === "too_few_items")).toBe(true);
  });

  it("passes when all requirements met", () => {
    const result = runCodeChecks("jsu", {
      executiveSummary: "word ".repeat(80),
      keyFindings: "one\ntwo\nthree\nfour\nfive\nsix",
      cloInterpretation: "word ".repeat(60),
      coverageAnalysis: "word ".repeat(100),
      conclusion: "word ".repeat(120),
    });
    expect(result.valid).toBe(true);
  });

  it("returns valid for doc types with no depth requirements", () => {
    const result = runCodeChecks("cap", {});
    expect(result.valid).toBe(true);
  });
});
```

- [ ] **Step 2: Implement validation**

```typescript
// src/lib/validate/index.ts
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

export function runCodeChecks(
  docType: string,
  data: Record<string, string>,
): ValidationResult {
  const reqs = DEPTH_REQUIREMENTS[docType];
  if (!reqs) return { valid: true, issues: [] };

  const issues: FieldIssue[] = [];

  for (const [field, req] of Object.entries(reqs)) {
    const value = data[field] ?? "";

    if (value.trim() === "") {
      issues.push({ field, issue: "empty" });
      continue;
    }

    if (req.minWords && wordCount(value) < req.minWords) {
      issues.push({ field, issue: "too_short", actual: wordCount(value), required: req.minWords });
    }

    if (req.minItems && itemCount(value) < req.minItems) {
      issues.push({ field, issue: "too_few_items", actual: itemCount(value), required: req.minItems });
    }
  }

  return { valid: issues.length === 0, issues };
}

export async function expandThinFields(
  provider: LlmProvider,
  docType: string,
  data: Record<string, string>,
  issues: FieldIssue[],
): Promise<Record<string, string>> {
  if (issues.length === 0) return {};

  const reqs = DEPTH_REQUIREMENTS[docType] ?? {};
  const fieldsToExpand = issues.map((i) => {
    const req = reqs[i.field];
    const current = data[i.field] ?? "";
    return `"${i.field}": currently "${current.slice(0, 100)}..." — REQUIREMENT: ${req?.description ?? "expand this field"}${req?.minWords ? ` (min ${req.minWords} words)` : ""}`;
  }).join("\n");

  const prompt = `The following fields are below minimum quality. Expand each to meet the requirements. Use MQA COPPA terminology. Return ONLY a JSON object with the improved fields.\n\n${fieldsToExpand}`;

  const { z } = await import("zod");
  const schema = z.record(z.string(), z.string());

  const result = await provider.generateStructured({
    system: "You are an MQA academic quality auditor. Expand these thin fields to meet accreditation standards.",
    prompt,
    schema,
  });

  if (result.ok) return result.data;
  return {};
}
```

- [ ] **Step 3: Run tests, commit**

```bash
pnpm test -- src/lib/validate/
git add src/lib/validate/
git commit -m "feat: add validation layer with code checks and thin-field expansion"
```

---

### Task 8: Pipeline orchestrator

**Files:**
- Create: `src/lib/pipeline/index.ts`

- [ ] **Step 1: Create the 3-pass pipeline**

```typescript
// src/lib/pipeline/index.ts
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

  // ── Pass 1: EXTRACT ──────────────────────────────────────────────
  const schema = getExtractSchema(docType);
  if (!schema) {
    throw new Error(`No extraction schema for docType: ${docType}`);
  }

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

  // ── COMPUTE (code, no LLM) ───────────────────────────────────────
  const computed = computeDocumentData(docType, extracted, metadata);

  // ── Pass 2: ANALYZE ──────────────────────────────────────────────
  const t1 = Date.now();
  const analysisPrompt = buildAnalysisPrompt(
    docType,
    JSON.stringify(extracted, null, 2),
    JSON.stringify(computed, null, 2),
  );

  // Analysis uses streamChat (not structured) for longer, richer output
  let analysisText = "";
  for await (const event of provider.streamChat({
    system: ANALYZE_SYSTEM_PROMPT,
    messages: [{ role: "user", content: analysisPrompt + "\n\nRespond with ONLY valid JSON." }],
  })) {
    if (event.type === "text") analysisText += event.text;
  }

  let analysis: Record<string, unknown> = {};
  try {
    // Strip markdown code blocks if present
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
  const analyzeMs = Date.now() - t1;
  log.info("pipeline.analyze_done", { docType, ms: analyzeMs, keys: Object.keys(analysis).length });

  // ── MERGE ────────────────────────────────────────────────────────
  const flatExtracted = flattenForTemplate(extracted);
  const flatAnalysis = flattenForTemplate(analysis);
  const merged = { ...flatExtracted, ...computed, ...flatAnalysis };

  // ── Pass 3: VALIDATE ─────────────────────────────────────────────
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
```

- [ ] **Step 2: Commit**

```bash
git add src/lib/pipeline/
git commit -m "feat: add 3-pass document pipeline (extract → compute → analyze → validate)"
```

---

### Task 9: Integrate pipeline into handler

**Files:**
- Modify: `src/lib/whatsapp/handler.ts`

- [ ] **Step 1: Replace the document generation loop**

In `handler.ts`, replace the entire document generation section (the `for (const task of docTypes)` loop, approximately lines 132-203) with the pipeline call. Keep everything before (contact/conversation setup, document extraction) and after (message storage, completion notification) unchanged.

The key change — replace:
```typescript
const jsonPrompt = getJsonPromptForDocType(task.docType);
// ... streamChat, parseLlmJson, Part 2/3 calls, flattenForTemplate ...
```

With:
```typescript
import { runDocumentPipeline } from "../pipeline";

// Inside the for loop, replace the LLM call section:
const pipelineResult = await runDocumentPipeline(
  provider,
  task.docType,
  docContent,
  { fileName: input.document?.fileName ?? "uploaded document", date: new Date() },
);
const flatData = pipelineResult.data;
```

The rest (template fill, PDF conversion, storage, WhatsApp send) stays exactly the same.

Also update the import to remove `getJsonPromptForDocType`, `getJsonPromptPart2`, `getJsonPromptPart3`, `parseLlmJson` — these are no longer needed from `docx-generator.ts`.

- [ ] **Step 2: Verify syntax**

```bash
pnpm typecheck
```

- [ ] **Step 3: Commit**

```bash
git add src/lib/whatsapp/handler.ts
git commit -m "feat: replace monolithic LLM calls with 3-pass pipeline in handler"
```

---

### Task 10: Template cleanup

**Files:**
- Create: `scripts/patch-templates-v2.ts`
- Modify: `src/lib/whatsapp/templates/lesson-plan-template.docx`
- Modify: `src/lib/whatsapp/templates/jsu-cloplo-template.docx`

- [ ] **Step 1: Create template patch script**

```typescript
// scripts/patch-templates-v2.ts
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

async function patchTemplate(templatePath: string, removals: string[], additions: { before: string; xml: string }[]) {
  const PizZip = (await import("pizzip")).default;
  const content = readFileSync(templatePath);
  const zip = new PizZip(content);
  let xml = zip.file("word/document.xml")?.asText() ?? "";

  // Remove placeholders
  for (const ph of removals) {
    const regex = new RegExp(`<w:p[^>]*>.*?\\{${ph}\\}.*?</w:p>`, "gs");
    const before = xml.length;
    xml = xml.replace(regex, "");
    if (xml.length < before) {
      console.log(`  Removed: {${ph}}`);
    }
  }

  // Add new content
  for (const add of additions) {
    if (xml.includes(add.before)) {
      xml = xml.replace(add.before, add.xml + add.before);
      console.log(`  Added content before: ${add.before.slice(0, 50)}...`);
    }
  }

  zip.file("word/document.xml", xml);
  writeFileSync(templatePath, Buffer.from(zip.generate({ type: "nodebuffer" })));
  console.log(`Updated: ${templatePath}`);
}

const templateDir = join(process.cwd(), "src/lib/whatsapp/templates");

(async () => {
  // 1. Lesson Plan: remove Brief 5 and assess5
  console.log("\n=== Lesson Plan: removing Brief 5 ===");
  const brief5Fields = [];
  for (const prefix of ["assess5", "brief5"]) {
    for (const suffix of ["name", "weight", "submission", "clo", "mode", "course", "assessment", "weighting", "purpose", "requirements", "evidence",
      "rubric1_criterion", "rubric1_weight", "rubric1_excellent", "rubric1_good", "rubric1_satisfactory", "rubric1_weak",
      "rubric2_criterion", "rubric2_weight", "rubric2_excellent", "rubric2_good", "rubric2_satisfactory", "rubric2_weak",
      "rubric3_criterion", "rubric3_weight", "rubric3_excellent", "rubric3_good", "rubric3_satisfactory", "rubric3_weak"]) {
      brief5Fields.push(`${prefix}_${suffix}`);
    }
  }
  await patchTemplate(join(templateDir, "lesson-plan-template.docx"), brief5Fields, []);

  // 2. JSU: add CLO interpretation placeholders and coverage table
  console.log("\n=== JSU: adding CLO interpretations + coverage table ===");
  const coverageTableXml = `<w:p><w:pPr><w:pStyle w:val="Heading2"/></w:pPr><w:r><w:t>4.1 CLO-Level Interpretation</w:t></w:r></w:p>` +
    `<w:p><w:r><w:t>{clo1_interpretation}</w:t></w:r></w:p>` +
    `<w:p><w:r><w:t>{clo2_interpretation}</w:t></w:r></w:p>` +
    `<w:p><w:r><w:t>{clo3_interpretation}</w:t></w:r></w:p>` +
    `<w:p><w:r><w:t>{clo4_interpretation}</w:t></w:r></w:p>`;

  await patchTemplate(join(templateDir, "jsu-cloplo-template.docx"), [], []);
  // Add CLO interpretations manually since the template structure is complex
  const jsuPath = join(templateDir, "jsu-cloplo-template.docx");
  const PizZip = (await import("pizzip")).default;
  const jsuContent = readFileSync(jsuPath);
  const jsuZip = new PizZip(jsuContent);
  let jsuXml = jsuZip.file("word/document.xml")?.asText() ?? "";

  // Add CLO interpretation placeholders before conclusion
  const bodyEnd = jsuXml.lastIndexOf("</w:body>");
  if (bodyEnd !== -1) {
    jsuXml = jsuXml.slice(0, bodyEnd) + coverageTableXml + jsuXml.slice(bodyEnd);
    jsuZip.file("word/document.xml", jsuXml);
    writeFileSync(jsuPath, Buffer.from(jsuZip.generate({ type: "nodebuffer" })));
    console.log("  Added CLO interpretation placeholders");
  }

  console.log("\nDone.");
})();
```

- [ ] **Step 2: Run the script**

```bash
pnpm tsx scripts/patch-templates-v2.ts
```

- [ ] **Step 3: Commit**

```bash
git add scripts/patch-templates-v2.ts src/lib/whatsapp/templates/
git commit -m "feat: template cleanup — remove Brief 5, add CLO interpretations to JSU"
```

---

### Task 11: Clean up docx-generator.ts

**Files:**
- Modify: `src/lib/whatsapp/docx-generator.ts`

- [ ] **Step 1: Remove replaced functions**

Remove `getJsonPromptForDocType()`, `getJsonPromptPart2()`, `getJsonPromptPart3()`, and `parseLlmJson()` from `docx-generator.ts`. These are replaced by Zod schemas and the pipeline.

Keep: `generateDocxFromTemplate()`, `convertDocxToPdf()`, `flattenForTemplate()`.

- [ ] **Step 2: Commit**

```bash
git add src/lib/whatsapp/docx-generator.ts
git commit -m "refactor: remove replaced JSON prompt functions from docx-generator"
```

---

### Task 12: Integration tests

**Files:**
- Create: `src/lib/pipeline/__tests__/pipeline.test.ts`

- [ ] **Step 1: Write pipeline integration tests**

```typescript
// src/lib/pipeline/__tests__/pipeline.test.ts
import { describe, it, expect } from "vitest";
import { computeDocumentData } from "../../compute";
import { runCodeChecks } from "../../validate";
import { getExtractSchema } from "../../prompts/schemas";

describe("pipeline integration", () => {
  it("extract schema exists for all doc types", () => {
    for (const dt of ["jsu", "table4", "lesson_plan", "cqi", "teaching_activities", "cap", "teaching_notes"]) {
      expect(getExtractSchema(dt)).not.toBeNull();
    }
  });

  it("compute + validate produces valid JSU data", () => {
    const extracted = {
      courseCode: "MBA1123",
      courseTitle: "Accounting and Finance",
      assessments: [
        { code: "A1", component: "Assignment", weight: 20, basis: 20, items: 5, clo_mapping: { CLO1: 12, CLO2: 8 } },
        { code: "A2", component: "Case Study", weight: 20, basis: 20, items: 4, clo_mapping: { CLO3: 8, CLO4: 12 } },
        { code: "A2P", component: "Presentation", weight: 20, basis: 20, items: 7, clo_mapping: { CLO1: 20 } },
        { code: "A3", component: "Final", weight: 40, basis: 200, items: 16, clo_mapping: { CLO2: 10, CLO3: 14, CLO4: 16 } },
      ],
    };

    const computed = computeDocumentData("jsu", extracted, { fileName: "test.pdf", date: new Date() });

    // Chart data present
    expect(computed.clo1_marks).toBe("32");
    expect(computed.a1_clo1).toBe("12");
    expect(computed.assessmentStructure).toBe("A1 20% | A2 20% | A2P 20% | A3 40%");

    // Add mock analysis data for validation
    const merged = {
      ...computed,
      executiveSummary: "word ".repeat(80),
      keyFindings: "one\ntwo\nthree\nfour\nfive\nsix",
      cloInterpretation: "word ".repeat(60),
      coverageAnalysis: "word ".repeat(100),
      conclusion: "word ".repeat(120),
    };

    const validation = runCodeChecks("jsu", merged);
    expect(validation.valid).toBe(true);
  });

  it("compute produces SLT for table4", () => {
    const computed = computeDocumentData("table4", { creditValue: 3 }, { fileName: "t.pdf", date: new Date() });
    expect(Number(computed.lecture_hours)).toBeGreaterThan(0);
    expect(Number(computed.self_study_hours)).toBeGreaterThan(0);
  });
});
```

- [ ] **Step 2: Run all tests**

```bash
pnpm test
```

- [ ] **Step 3: Commit**

```bash
git add src/lib/pipeline/__tests__/
git commit -m "test: add pipeline integration tests"
```

---

## Verification Checklist

After all tasks:
1. `pnpm test` — all tests pass
2. `pnpm typecheck` — no type errors
3. Branch is `feature/quality-improvement`, main untouched
4. Pipeline orchestrator handles all 7 doc types
5. JSU compute layer produces correct mark matrices for chart generation
6. Few-shot examples loaded from JSON files
7. Validation catches thin fields and expands them
8. Template cleanup removes Brief 5, adds CLO interpretations
