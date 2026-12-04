/**
 * Zod extraction schemas for all 7 document types (Pass 1 — factual extraction only).
 *
 * These schemas define ONLY the fields extracted from the source document
 * (Table 4, JSU, lesson plan, etc.). Analysis fields computed in Pass 2 are
 * NOT included here.
 *
 * Used with `generateStructured<T>()` for type-safe, validated LLM output.
 */

import { z } from "zod";

// ---------------------------------------------------------------------------
// Shared sub-schemas
// ---------------------------------------------------------------------------

const cloBaseSchema = z.object({
  id: z.string().describe("CLO identifier e.g. CLO1"),
  statement: z.string().describe("Full CLO outcome statement"),
  plo: z.string().describe("Mapped PLO identifier e.g. PLO1"),
});

// ---------------------------------------------------------------------------
// 1. JSU (Jadual Spesifikasi Ujian) — outcome_analysis / lekir
// ---------------------------------------------------------------------------

export const jsuExtractSchema = z.object({
  courseCode: z.string(),
  courseTitle: z.string(),
  semester: z.string().optional().default(""),
  lecturer: z.string().optional().default(""),
  clos: z.array(
    cloBaseSchema.extend({
      bloom: z.string().describe("Bloom's taxonomy code e.g. C4"),
      coverage: z.string().optional().default("").describe("Lesson-plan weeks/topics that cover this CLO"),
    }),
  ),
  assessments: z.array(
    z.object({
      code: z.string().describe("Assessment code e.g. A1"),
      component: z.string().describe("Assessment component name"),
      weight: z.number().describe("Course weight percentage"),
      basis: z.number().describe("Raw marks basis e.g. 20"),
      items: z.number().int().describe("Number of items/questions"),
      allocation: z.string().optional().default("").describe("Mark allocation description"),
      clo_mapping: z
        .record(z.string(), z.number())
        .describe("CLO id → allocated marks e.g. { CLO1: 10, CLO2: 10 }"),
    }),
  ),
});

export type JsuExtract = z.infer<typeof jsuExtractSchema>;

// ---------------------------------------------------------------------------
// 2. Table 4 — course information (table4 / jebat)
// ---------------------------------------------------------------------------

export const table4ExtractSchema = z.object({
  courseCode: z.string(),
  courseTitle: z.string(),
  courseName: z.string().optional().default(""),
  classification: z.string().optional().default("").describe("e.g. Core, Elective"),
  synopsis: z.string(),
  semester: z.string().optional().default(""),
  yearOffered: z.string().optional().default(""),
  creditValue: z.number().describe("Credit hours as a number"),
  prerequisite: z.string().optional().default("None"),
  staff: z
    .array(z.string())
    .optional()
    .default([])
    .describe("Academic staff names"),
  clos: z.array(
    cloBaseSchema.extend({
      teaching: z.string().optional().default("").describe("Teaching methods for this CLO"),
      assessment: z.string().optional().default("").describe("Assessment methods for this CLO"),
    }),
  ),
  skills: z
    .array(z.string())
    .optional()
    .default([])
    .describe("Transferable skills listed"),
  references: z.string().optional().default("").describe("Reference list as extracted text"),
  practicalHours: z.number().optional().default(0).describe("Total practical/lab hours if stated"),
});

export type Table4Extract = z.infer<typeof table4ExtractSchema>;

// ---------------------------------------------------------------------------
// 3. Lesson Plan — lesson_plan / kasturi
// ---------------------------------------------------------------------------

export const lessonPlanExtractSchema = z.object({
  courseCode: z.string(),
  courseTitle: z.string(),
  creditValue: z.number().optional().default(3),
  prerequisite: z.string().optional().default("None"),
  clos: z.array(
    cloBaseSchema.extend({
      methods: z.string().optional().default("").describe("Teaching and assessment methods"),
    }),
  ),
  weeks: z
    .array(
      z.object({
        week: z.number().int().describe("Week number"),
        topic: z.string().describe("Topic and subtopics"),
        clo: z.string().describe("CLO(s) covered e.g. CLO1, CLO2"),
        activities: z.string().describe("Teaching and learning activities"),
        preparation: z
          .string()
          .optional()
          .default("")
          .describe("Student preparation / independent learning"),
        milestone: z
          .string()
          .optional()
          .default("")
          .describe("Assessment milestone if any"),
      }),
    )
    .min(14),
  assessments: z.array(
    z.object({
      name: z.string().describe("Assessment name"),
      weight: z.number().describe("Weight percentage"),
      submission: z.string().describe("Submission week or date"),
      clo: z.string().describe("Mapped CLO(s)"),
      mode: z.string().describe("Mode e.g. Individual, Group, Online"),
    }),
  ),
});

export type LessonPlanExtract = z.infer<typeof lessonPlanExtractSchema>;

// ---------------------------------------------------------------------------
// 4. CQI Report — qa_review / tuah
// ---------------------------------------------------------------------------

export const cqiExtractSchema = z.object({
  courseCode: z.string(),
  courseTitle: z.string(),
  clos: z.array(cloBaseSchema),
  assessments: z.array(
    z.object({
      code: z.string().describe("Assessment code e.g. A1"),
      component: z.string(),
      weight: z.number(),
    }),
  ),
  students: z
    .array(
      z.object({
        name: z.string(),
        a1: z.number().describe("Marks for A1"),
        a2: z.number().describe("Marks for A2"),
        a2p: z.number().describe("Marks for A2P (presentation)"),
        a3: z.number().describe("Marks for A3 (final assessment)"),
        total: z.number().describe("Total marks out of 100"),
      }),
    )
    .min(3),
  clo_attainments: z.array(
    z.object({
      id: z.string().describe("CLO identifier"),
      plo: z.string().describe("Mapped PLO"),
      attainment: z.number().describe("Class attainment percentage for this CLO"),
    }),
  ),
});

export type CqiExtract = z.infer<typeof cqiExtractSchema>;

// ---------------------------------------------------------------------------
// 5. Teaching & Learning Activities — tla_plan / lekiu
// ---------------------------------------------------------------------------

export const teachingActivitiesExtractSchema = z.object({
  courseCode: z.string(),
  courseTitle: z.string(),
  creditValue: z.number().optional().default(3),
  programme: z.string().optional().default(""),
  clos: z.array(
    z.object({
      id: z.string(),
      outcome: z.string().describe("Full CLO outcome statement"),
      plo: z.string(),
      implication: z
        .string()
        .optional()
        .default("")
        .describe("Activity implication — what students must DO"),
    }),
  ),
  gaps: z
    .array(
      z.object({
        area: z.string().describe("Gap area e.g. Weekly activities, Theory-to-practice"),
        observation: z.string(),
        improvement: z.string().describe("Recommended improvement"),
      }),
    )
    .optional()
    .default([]),
});

export type TeachingActivitiesExtract = z.infer<typeof teachingActivitiesExtractSchema>;

// ---------------------------------------------------------------------------
// 6. Course Assessment Plan (CAP) — assessment_plan / bendahara
// ---------------------------------------------------------------------------
// The CAP template is pre-formatted; only the course identity is extracted.

export const capExtractSchema = z.object({
  courseCode: z.string(),
  courseTitle: z.string(),
});

export type CapExtract = z.infer<typeof capExtractSchema>;

// ---------------------------------------------------------------------------
// 7. Teaching Notes / Course Outline — course_outline / kasturi
// ---------------------------------------------------------------------------

export const teachingNotesExtractSchema = z.object({
  courseCode: z.string(),
  courseTitle: z.string(),
  weeks: z
    .array(
      z.object({
        title: z.string().describe("Week/topic title"),
        objectives: z.string().describe("Learning objectives for the week"),
        concepts: z.string().describe("Key concepts covered"),
        activities: z.string().describe("In-class and independent activities"),
        questions: z
          .string()
          .optional()
          .default("")
          .describe("Discussion or reflection questions"),
        references: z
          .string()
          .optional()
          .default("")
          .describe("Reading references for the week"),
      }),
    )
    .min(14),
});

export type TeachingNotesExtract = z.infer<typeof teachingNotesExtractSchema>;

// ---------------------------------------------------------------------------
// Registry — maps document type id → schema
// ---------------------------------------------------------------------------

const SCHEMA_MAP: Record<string, z.ZodType<unknown>> = {
  outcome_analysis: jsuExtractSchema,
  clo_plo_matrix: jsuExtractSchema,
  table4: table4ExtractSchema,
  lesson_plan: lessonPlanExtractSchema,
  qa_review: cqiExtractSchema,
  tla_plan: teachingActivitiesExtractSchema,
  assessment_plan: capExtractSchema,
  course_outline: teachingNotesExtractSchema,
  // Short aliases used by compute/validate pipeline
  jsu: jsuExtractSchema,
  cqi: cqiExtractSchema,
  teaching_activities: teachingActivitiesExtractSchema,
  cap: capExtractSchema,
  teaching_notes: teachingNotesExtractSchema,
};

/**
 * Returns the extraction Zod schema for a given document type id,
 * or null if the type is not supported.
 */
export function getExtractSchema(docType: string): z.ZodType<unknown> | null {
  return SCHEMA_MAP[docType] ?? null;
}
