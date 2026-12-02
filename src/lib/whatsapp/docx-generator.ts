/**
 * Template-based DOCX document generation using docxtemplater.
 *
 * Instead of rendering LLM markdown output with pdfkit (unreliable formatting),
 * this module:
 * 1. Asks the LLM to output structured JSON data
 * 2. Fills IUC DOCX templates with that data using docxtemplater
 * 3. Returns the filled DOCX as a Buffer
 *
 * Each document type has its own DOCX template with {placeholders}.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

interface CourseData {
  courseCode: string;
  courseTitle: string;
  creditValue: number;
  prerequisite: string;
  programme: string;
  synopsis: string;
  academicStaff: string[];
  semester: string;
  yearOffered: string;
  clos: Array<{
    id: string;
    statement: string;
    bloom: string;
    domain: string;
    mappedPlo: string;
    teachingMethods: string;
    assessmentMethods: string;
  }>;
  weeklyPlan: Array<{
    week: number;
    topic: string;
    clo: string;
    teachingActivities: string;
    studentPreparation: string;
    assessmentMilestone: string;
  }>;
  assessments: Array<{
    name: string;
    weight: number;
    submission: string;
    mappedClo: string;
    mode: string;
  }>;
  transferableSkills: string[];
  references: string;
  specialRequirements: string;
}

/**
 * Generate a DOCX document from a template and structured data.
 * Uses docxtemplater to fill placeholders.
 */
export async function generateDocxFromTemplate(
  templatePath: string,
  data: Record<string, unknown>,
): Promise<Buffer> {
  const Docxtemplater = (await import("docxtemplater")).default;
  const PizZip = (await import("pizzip")).default;

  const templateBuffer = readFileSync(templatePath);
  const zip = new PizZip(templateBuffer);
  const doc = new Docxtemplater(zip, {
    paragraphLoop: true,
    linebreaks: true,
    delimiters: { start: "{{", end: "}}" },
  });

  doc.render(data);

  return Buffer.from(doc.getZip().generate({ type: "nodebuffer" }));
}

/**
 * Build the JSON prompt instruction for each document type.
 * This tells the LLM to output structured JSON instead of free text.
 */
export function getJsonPromptForDocType(docType: string, courseData?: Partial<CourseData>): string {
  const base = courseData ? `\nKnown course data: ${JSON.stringify(courseData)}` : "";

  switch (docType) {
    case "lesson_plan":
      return `You MUST respond with ONLY a valid JSON object (no explanation, no markdown, no code blocks). The JSON must have this exact structure:
{
  "courseCode": "string",
  "courseTitle": "string",
  "creditValue": number,
  "prerequisite": "string or None",
  "synopsis": "paragraph string",
  "clos": [
    {"id": "CLO1", "statement": "string with (TaxonomyCode, PLO#)", "mappedPlo": "PLO1", "teachingMethods": "string", "assessmentMethods": "string"}
  ],
  "weeklyPlan": [
    {"week": 1, "topic": "Topic and subtopics", "clo": "1.0", "teachingActivities": "Interactive lecture; guided discussion...", "studentPreparation": "Read assigned materials...", "assessmentMilestone": "Assessment briefing or empty string"}
  ],
  "assessments": [
    {"name": "Assignment", "weight": 20, "submission": "Week 5", "mappedClo": "CLO1, CLO2", "mode": "Individual written submission"}
  ]
}
Generate a COMPLETE 14-week lesson plan following IUC MBA standards. assessments must total 100% (60% continuous + 40% final).${base}`;

    case "cap":
      return `You MUST respond with ONLY a valid JSON object. The JSON must have this structure:
{
  "courseCode": "string",
  "courseTitle": "string",
  "creditValue": number,
  "programme": "Master of Business Administration",
  "clos": [
    {"id": "CLO1", "statement": "string", "bloom": "C4", "domain": "Cognitive", "mappedPlo": "PLO1"}
  ],
  "assessments": [
    {"code": "A1", "component": "Individual Assignment", "weight": 20, "mappedClo": "CLO1, CLO2", "submissionWeek": "Week 5", "mode": "Individual written", "description": "string"}
  ],
  "rubrics": [
    {"assessment": "A1", "criteria": [
      {"name": "Understanding of the issue", "weight": 15, "excellent": "Comprehensive, accurate...", "good": "Accurate and well-developed...", "satisfactory": "Adequate understanding...", "weak": "Limited, inaccurate..."}
    ]}
  ]
}
Generate a COMPLETE Course Assessment Plan following IUC CAP standards.${base}`;

    case "cqi":
      return `You MUST respond with ONLY a valid JSON object. The JSON must have this structure:
{
  "courseCode": "string",
  "courseTitle": "string",
  "assessmentStructure": "A1 20% | A2 20% | A2P 20% | A3 40%",
  "cohortSize": number,
  "classMean": number,
  "passRate": number,
  "closAttained": number,
  "cloMapping": [
    {"clo": "CLO1", "statement": "string", "plo": "PLO1", "coverage": "32%", "interpretation": "Strong emphasis"}
  ],
  "studentPerformance": [
    {"student": "Student 1", "a1": 18, "a2": 16, "a2p": 16, "a3": 32, "total": 82, "band": "Excellent"}
  ],
  "cloAttainment": [
    {"clo": "CLO1", "plo": "PLO1", "classAttainment": "80.94%", "benchmark": "65%", "status": "Attained", "interpretation": "string"}
  ],
  "cqiActions": [
    {"finding": "string", "action": "string", "evidence": "string", "review": "string"}
  ]
}
Generate based on the uploaded Table 4 data. Use realistic sample data for student scores.${base}`;

    case "jsu":
      return `You MUST respond with ONLY a valid JSON object. The JSON must have this structure:
{
  "courseCode": "string",
  "courseTitle": "string",
  "totalMarks": 100,
  "cloMapping": [
    {"clo": "CLO1", "statement": "string", "bloom": "C4 (Cognitive)", "plo": "PLO1", "lessonCoverage": "Weeks 1-3: Topic names"}
  ],
  "assessmentFramework": [
    {"code": "A1", "component": "Individual Assignment", "weight": 20, "rawBasis": 20, "items": 5, "allocation": "Stated: 4, 4, 4, 4, 4"}
  ],
  "assessmentMapping": [
    {"code": "A1", "items": [
      {"item": 1, "marks": 4, "primaryClo": "CLO1", "topic": "Topic name"}
    ]}
  ],
  "keyFindings": ["string bullet point"]
}
Generate a COMPLETE JSU and CLO-PLO Analysis following IUC standards.${base}`;

    case "teaching_activities":
      return `You MUST respond with ONLY a valid JSON object. The JSON must have this structure:
{
  "courseCode": "string",
  "courseTitle": "string",
  "creditValue": number,
  "proposalSummary": "paragraph string",
  "designPriorities": ["string", "string", "string", "string"],
  "anticipatedBenefits": {"studentEngagement": "string", "learningEvidence": "string", "assessmentReadiness": "string"},
  "cloActivityImplication": [
    {"clo": "CLO1", "outcome": "string", "mappedPlo": "PLO1", "activityImplication": "string"}
  ],
  "gapAnalysis": [
    {"area": "Weekly activities", "observation": "string", "recommendedImprovement": "string"}
  ],
  "weeklyActivities": [
    {"week": 1, "topic": "string", "clo": "CLO1", "activityAndMethod": "Named activity with 2-3 sentence description", "expectedEvidence": "Specific deliverable", "suggestedTool": "Canvas/slides"}
  ]
}
Generate a COMPLETE Teaching Activities Proposal following IUC standards for 14 weeks.${base}`;

    default:
      return `Respond with structured JSON data for the requested document type.${base}`;
  }
}

/**
 * Parse LLM response as JSON, handling common issues (code blocks, extra text).
 */
export function parseLlmJson(response: string): Record<string, unknown> | null {
  // Strip markdown code blocks if present.
  let cleaned = response.trim();
  if (cleaned.startsWith("```json")) cleaned = cleaned.slice(7);
  else if (cleaned.startsWith("```")) cleaned = cleaned.slice(3);
  if (cleaned.endsWith("```")) cleaned = cleaned.slice(0, -3);
  cleaned = cleaned.trim();

  // Find the first { and last } to extract JSON.
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end === -1) return null;

  try {
    return JSON.parse(cleaned.slice(start, end + 1));
  } catch {
    return null;
  }
}
