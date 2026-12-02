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
    delimiters: { start: "{", end: "}" },
  });

  doc.render(data);

  return Buffer.from(doc.getZip().generate({ type: "nodebuffer" }));
}

/**
 * Convert a DOCX buffer to PDF using LibreOffice.
 * Returns the PDF buffer, or null if LibreOffice is not available.
 */
export async function convertDocxToPdf(docxBuffer: Buffer): Promise<Buffer | null> {
  try {
    const { convert } = await import("libreoffice-convert");
    const { promisify } = await import("node:util");
    const convertAsync = promisify(convert);
    const pdf = await convertAsync(docxBuffer, ".pdf", undefined);
    return Buffer.from(pdf);
  } catch {
    return null; // LibreOffice not available
  }
}

/**
 * Build the JSON prompt instruction for each document type.
 * This tells the LLM to output structured JSON instead of free text.
 */
export function getJsonPromptForDocType(docType: string, courseData?: Partial<CourseData>): string {
  const base = courseData ? `\nKnown course data: ${JSON.stringify(courseData)}` : "";

  switch (docType) {
    case "table4":
      return `You MUST respond with ONLY a valid JSON object. The JSON must have this exact structure with ALL fields filled from the uploaded document:
{
  "courseName": "string", "courseCode": "string", "classification": "Major (core) or Compulsory etc",
  "synopsis": "paragraph string",
  "staff1": "name", "staff2": "name or empty", "staff3": "name or empty",
  "semester": "1 or 2 or 3", "yearOffered": "1-8",
  "creditValue": "number as string", "prerequisite": "string or None",
  "clo1_id": "CLO1", "clo1_statement": "full statement with (TaxonomyCode, PLO#)", "clo1_plo": "PLO1", "clo1_teaching": "Lecture, Tutorial", "clo1_assessment": "Assignment, Final Assessment",
  "clo2_id": "CLO2", "clo2_statement": "...", "clo2_plo": "PLO#", "clo2_teaching": "...", "clo2_assessment": "...",
  "clo3_id": "CLO3", "clo3_statement": "...", "clo3_plo": "PLO#", "clo3_teaching": "...", "clo3_assessment": "...",
  "clo4_id": "CLO4", "clo4_statement": "...", "clo4_plo": "PLO#", "clo4_teaching": "...", "clo4_assessment": "...",
  "cloPloMatrix": "Text description of CLO-PLO mapping matrix",
  "skill1": "Leadership, Autonomy and Responsibility", "skill2": "Cognitive skills", "skill3": "Interpersonal skills",
  "sltDistribution": "Text summary of SLT distribution",
  "specialRequirements": "string or None", "references": "string", "additionalInfo": "string or None",
  "findings": "Compliance findings summary"
}
Extract ALL data from the uploaded Table 4 document. Improve any weak CLOs with measurable verbs.${base}`;

    case "teaching_notes":
      return `You MUST respond with ONLY a valid JSON object. The JSON must have this exact structure for 14 weekly teaching notes:
{
  "courseCode": "string", "courseTitle": "string",
  "week1_title": "Topic title", "week1_objectives": "bullet points of learning objectives",
  "week1_concepts": "key concepts and theories", "week1_activities": "teaching activities description",
  "week1_questions": "discussion questions", "week1_references": "references for this topic",
  "week2_title": "...", "week2_objectives": "...", "week2_concepts": "...", "week2_activities": "...", "week2_questions": "...", "week2_references": "...",
  "week3_title": "...", "week3_objectives": "...", "week3_concepts": "...", "week3_activities": "...", "week3_questions": "...", "week3_references": "...",
  "week4_title": "...", "week4_objectives": "...", "week4_concepts": "...", "week4_activities": "...", "week4_questions": "...", "week4_references": "...",
  "week5_title": "...", "week5_objectives": "...", "week5_concepts": "...", "week5_activities": "...", "week5_questions": "...", "week5_references": "...",
  "week6_title": "...", "week6_objectives": "...", "week6_concepts": "...", "week6_activities": "...", "week6_questions": "...", "week6_references": "...",
  "week7_title": "...", "week7_objectives": "...", "week7_concepts": "...", "week7_activities": "...", "week7_questions": "...", "week7_references": "...",
  "week8_title": "...", "week8_objectives": "...", "week8_concepts": "...", "week8_activities": "...", "week8_questions": "...", "week8_references": "...",
  "week9_title": "...", "week9_objectives": "...", "week9_concepts": "...", "week9_activities": "...", "week9_questions": "...", "week9_references": "...",
  "week10_title": "...", "week10_objectives": "...", "week10_concepts": "...", "week10_activities": "...", "week10_questions": "...", "week10_references": "...",
  "week11_title": "...", "week11_objectives": "...", "week11_concepts": "...", "week11_activities": "...", "week11_questions": "...", "week11_references": "...",
  "week12_title": "...", "week12_objectives": "...", "week12_concepts": "...", "week12_activities": "...", "week12_questions": "...", "week12_references": "...",
  "week13_title": "...", "week13_objectives": "...", "week13_concepts": "...", "week13_activities": "...", "week13_questions": "...", "week13_references": "...",
  "week14_title": "...", "week14_objectives": "...", "week14_concepts": "...", "week14_activities": "...", "week14_questions": "...", "week14_references": "..."
}
Generate detailed teaching notes for all 14 weeks based on the Table 4 topics. Include real academic references.${base}`;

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
