import { z } from "zod";

/**
 * Document templates are structural: which sections a document has, guidance
 * for each, and the columns of any table. A table may declare a `purpose`,
 * which lets coursefile.ai run the matching validator on the document's contents.
 *
 * Templates never encode regulator requirements on their own — an institution
 * adapts a template to its official form, cites the source, and a QA officer
 * verifies it (same workflow as rulesets).
 */

export const TABLE_PURPOSES = ["assessment_plan", "clo_list", "weekly_plan"] as const;
export type TablePurpose = (typeof TABLE_PURPOSES)[number];

/** Column keys a purpose needs so validators can find the data. */
export const PURPOSE_COLUMNS: Record<TablePurpose, readonly string[]> = {
  assessment_plan: ["assessment", "weight", "clos"],
  clo_list: ["code", "statement", "level"],
  weekly_plan: ["week", "topic", "clos"],
};

export const columnSchema = z.object({
  key: z.string().regex(/^[a-z][a-z0-9_]*$/, "column key must be snake_case"),
  label: z.string().trim().min(1).max(80),
});

export const sectionSchema = z.object({
  heading: z.string().trim().min(1).max(160),
  guidance: z.string().trim().max(1000).optional(),
  table: z
    .object({
      purpose: z.enum(TABLE_PURPOSES).nullable().default(null),
      columns: z.array(columnSchema).min(1).max(12),
    })
    .optional(),
});

export const templateDefinitionSchema = z
  .object({
    sections: z.array(sectionSchema).min(1).max(40),
  })
  .superRefine((def, ctx) => {
    def.sections.forEach((section, i) => {
      const table = section.table;
      if (!table) return;
      const keys = table.columns.map((c) => c.key);
      if (new Set(keys).size !== keys.length) {
        ctx.addIssue({ code: "custom", path: ["sections", i, "table", "columns"], message: "column keys must be unique" });
      }
      if (table.purpose) {
        for (const required of PURPOSE_COLUMNS[table.purpose]) {
          if (!keys.includes(required)) {
            ctx.addIssue({
              code: "custom",
              path: ["sections", i, "table", "columns"],
              message: `a ${table.purpose} table needs a "${required}" column`,
            });
          }
        }
      }
    });
  });

export type TemplateDefinition = z.infer<typeof templateDefinitionSchema>;
export type TemplateSection = z.infer<typeof sectionSchema>;

export const STARTER_SOURCE =
  "coursefile.ai structural starter — not an official regulator or institutional form. Adapt it to your institution's official template, cite that source, and have a QA officer verify it.";

/**
 * Platform starters (seeded as global, draft_unverified templates).
 * Deliberately generic: section names are common curriculum-document structure,
 * not regulator-mandated fields. There is NO Table 4 starter until an SME
 * supplies the authoritative field list (docs/ACADEMIC-RULES.md, B-2).
 */
export const STARTER_TEMPLATES: Array<{ docType: string; name: string; version: string; definition: TemplateDefinition }> = [
  {
    docType: "assessment_plan",
    name: "Assessment plan (starter)",
    version: "0.1.0",
    definition: {
      sections: [
        { heading: "Course details", guidance: "Course code, name, credit value and semester." },
        {
          heading: "Assessment plan",
          guidance: "One row per assessment task. Weights must total the value set in the active ruleset. List the CLOs each task assesses, e.g. CLO1, CLO2.",
          table: {
            purpose: "assessment_plan",
            columns: [
              { key: "assessment", label: "Assessment" },
              { key: "weight", label: "Weight (%)" },
              { key: "clos", label: "CLOs assessed" },
              { key: "timing", label: "Week / timing" },
            ],
          },
        },
        { heading: "Notes", guidance: "Rubrics, moderation arrangements and any institutional requirements [TO VERIFY]." },
      ],
    },
  },
  {
    docType: "lesson_plan",
    name: "Weekly lesson plan (starter)",
    version: "0.1.0",
    definition: {
      sections: [
        { heading: "Course details", guidance: "Course code, name, credit value, delivery mode." },
        {
          heading: "Weekly plan",
          guidance: "One row per teaching week. Reference the CLOs each week develops.",
          table: {
            purpose: "weekly_plan",
            columns: [
              { key: "week", label: "Week" },
              { key: "topic", label: "Topic" },
              { key: "clos", label: "CLOs" },
              { key: "activities", label: "Teaching & learning activities" },
              { key: "assessment", label: "Assessment" },
            ],
          },
        },
      ],
    },
  },
  {
    docType: "outcome_analysis",
    name: "CLO analysis (starter)",
    version: "0.1.0",
    definition: {
      sections: [
        { heading: "Course details" },
        {
          heading: "Course learning outcomes",
          guidance: "Each CLO starts with one measurable verb; the level must match the verb.",
          table: {
            purpose: "clo_list",
            columns: [
              { key: "code", label: "Code" },
              { key: "statement", label: "Statement" },
              { key: "level", label: "Taxonomy level" },
            ],
          },
        },
        { heading: "Alignment commentary", guidance: "Discuss CLO–PLO alignment and gaps." },
      ],
    },
  },
];
