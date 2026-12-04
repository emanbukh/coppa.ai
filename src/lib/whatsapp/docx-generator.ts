/**
 * Template-based DOCX document generation using docxtemplater.
 * LLM outputs flat JSON with keys matching template {placeholders}.
 * docxtemplater fills the DOCX template with the data.
 */
import { readFileSync } from "node:fs";
import { generateChartsForDocument } from "../charts";

export async function generateDocxFromTemplate(
  templatePath: string,
  data: Record<string, unknown>,
  docType?: string,
): Promise<Buffer> {
  const Docxtemplater = (await import("docxtemplater")).default;
  const PizZip = (await import("pizzip")).default;

  // Build chart image map and inject captions if docType is provided.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const modules: any[] = [];
  let chartMap = new Map<string, Buffer>();

  if (docType) {
    try {
      const stringData: Record<string, string> = {};
      for (const [k, v] of Object.entries(data)) {
        stringData[k] = String(v ?? "");
      }
      const chartResults = await generateChartsForDocument(docType, stringData);
      chartMap = new Map(chartResults.map((chart) => {
        (data as Record<string, unknown>)[`${chart.placeholder}_caption`] = chart.caption;
        return [chart.placeholder, chart.buffer] as [string, Buffer];
      }));

      if (chartMap.size > 0) {
        // @ts-expect-error — no type declarations for this package
        const ImageModule = (await import("docxtemplater-image-module-free")).default;
        const imageModule = new ImageModule({
          centered: true,
          getImage(tagValue: string) {
            return chartMap.get(tagValue) ?? Buffer.alloc(0);
          },
          getSize() {
            return [480, 320] as [number, number];
          },
        });
        modules.push(imageModule);
      }
    } catch {
      // Chart generation failed — proceed without charts.
    }
  }

  const templateBuffer = readFileSync(templatePath);
  const zip = new PizZip(templateBuffer);
  const doc = new Docxtemplater(zip, {
    paragraphLoop: true,
    linebreaks: true,
    delimiters: { start: "{", end: "}" },
    modules,
    // Return empty string for missing keys instead of "undefined"
    nullGetter() { return ""; },
  });

  doc.render(data);
  return Buffer.from(doc.getZip().generate({ type: "nodebuffer" }));
}

export async function convertDocxToPdf(docxBuffer: Buffer): Promise<Buffer | null> {
  try {
    const { convert } = await import("libreoffice-convert");
    const { promisify } = await import("node:util");
    const convertAsync = promisify(convert);
    return Buffer.from(await convertAsync(docxBuffer, ".pdf", undefined));
  } catch {
    return null;
  }
}

/**
 * Flatten nested LLM JSON into flat keys for templates.
 * Also maps common LLM field names to template field names.
 */
export function flattenForTemplate(data: Record<string, unknown>): Record<string, string> {
  const flat: Record<string, string> = {};

  // Filter out literal "undefined", "null", "..." values the LLM sometimes returns
  const clean = (v: string): string => {
    const trimmed = v.trim();
    if (trimmed === "undefined" || trimmed === "null" || trimmed === "...") return "";
    return trimmed;
  };

  for (const [key, value] of Object.entries(data)) {
    if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
      flat[key] = clean(String(value));
    } else if (Array.isArray(value)) {
      // Arrays: flatten each item with index-based keys
      for (let i = 0; i < value.length; i++) {
        const item = value[i];
        if (typeof item === "object" && item !== null) {
          for (const [sk, sv] of Object.entries(item as Record<string, unknown>)) {
            flat[`${key}${i + 1}_${sk}`] = clean(String(sv ?? ""));
          }
        } else {
          flat[`${key}${i + 1}`] = clean(String(item ?? ""));
        }
      }
    } else if (typeof value === "object" && value !== null) {
      for (const [sk, sv] of Object.entries(value as Record<string, unknown>)) {
        flat[`${key}_${sk}`] = clean(String(sv ?? ""));
        flat[sk] = clean(String(sv ?? ""));
      }
    }
  }

  return flat;
}

/**
 * Build JSON prompt for each document type. Keys MUST match template {placeholders} exactly.
 */
export function getJsonPromptForDocType(docType: string): string {
  const instruction = "You MUST respond with ONLY a valid JSON object. No explanation, no markdown, no code blocks. Just the JSON.";

  switch (docType) {
    case "table4":
      return `${instruction} Use these EXACT keys:
{
  "courseName":"string","courseCode":"string","classification":"Major (core)","synopsis":"paragraph",
  "staff1":"name","staff2":"name or empty","staff3":"name or empty",
  "semester":"1","yearOffered":"2","creditValue":"6","prerequisite":"None",
  "clo1_id":"CLO1","clo1_statement":"full statement (TaxonomyCode, PLO#)","clo1_plo":"PLO1","clo1_teaching":"Lecture, Tutorial","clo1_assessment":"Assignment",
  "clo2_id":"CLO2","clo2_statement":"...","clo2_plo":"PLO#","clo2_teaching":"...","clo2_assessment":"...",
  "clo3_id":"CLO3","clo3_statement":"...","clo3_plo":"PLO#","clo3_teaching":"...","clo3_assessment":"...",
  "clo4_id":"CLO4","clo4_statement":"...","clo4_plo":"PLO#","clo4_teaching":"...","clo4_assessment":"...",
  "cloPloMatrix":"CLO1→PLO1, CLO2→PLO8...","skill1":"Communication Skills","skill2":"...","skill3":"...",
  "sltDistribution":"Total SLT summary","specialRequirements":"string","references":"string","additionalInfo":"string",
  "lecture_hours":"28","tutorial_hours":"14","practical_hours":"0","self_study_hours":"78",
  "findings":"Compliance findings summary"
}`;

    case "lesson_plan":
      // SPLIT into Part A (returned here) — Part B retrieved via getJsonPromptForDocTypePart2()
      return `${instruction} Use these EXACT keys — this is PART 1 (course info + 14 weeks):
{
  "courseCode":"string","courseTitle":"string","creditValue":"3","prerequisite":"None","synopsis":"paragraph",
  "clo1_id":"CLO1","clo1_statement":"statement (C4,PLO1)","clo1_plo":"PLO1","clo1_methods":"Lecture, Tutorial; Assignment",
  "clo2_id":"CLO2","clo2_statement":"...","clo2_plo":"PLO#","clo2_methods":"...",
  "clo3_id":"CLO3","clo3_statement":"...","clo3_plo":"PLO#","clo3_methods":"...",
  "clo4_id":"CLO4","clo4_statement":"...","clo4_plo":"PLO#","clo4_methods":"...",
  "week1_topic":"Topic and subtopics","week1_clo":"1.0","week1_activities":"Interactive lecture; guided discussion","week1_preparation":"Read assigned materials","week1_milestone":"Assessment briefing",
  "week2_topic":"...","week2_clo":"1.0","week2_activities":"...","week2_preparation":"...","week2_milestone":"",
  "week3_topic":"...","week3_clo":"...","week3_activities":"...","week3_preparation":"...","week3_milestone":"",
  "week4_topic":"...","week4_clo":"...","week4_activities":"...","week4_preparation":"...","week4_milestone":"",
  "week5_topic":"...","week5_clo":"...","week5_activities":"...","week5_preparation":"...","week5_milestone":"",
  "week6_topic":"...","week6_clo":"...","week6_activities":"...","week6_preparation":"...","week6_milestone":"",
  "week7_topic":"...","week7_clo":"...","week7_activities":"...","week7_preparation":"...","week7_milestone":"",
  "week8_topic":"...","week8_clo":"...","week8_activities":"...","week8_preparation":"...","week8_milestone":"",
  "week9_topic":"...","week9_clo":"...","week9_activities":"...","week9_preparation":"...","week9_milestone":"",
  "week10_topic":"...","week10_clo":"...","week10_activities":"...","week10_preparation":"...","week10_milestone":"",
  "week11_topic":"...","week11_clo":"...","week11_activities":"...","week11_preparation":"...","week11_milestone":"",
  "week12_topic":"...","week12_clo":"...","week12_activities":"...","week12_preparation":"...","week12_milestone":"",
  "week13_topic":"...","week13_clo":"...","week13_activities":"...","week13_preparation":"...","week13_milestone":"",
  "week14_topic":"...","week14_clo":"...","week14_activities":"...","week14_preparation":"...","week14_milestone":""
}
Generate ALL 14 weeks with real topics from the course syllabus.`;

    case "teaching_notes":
      return `${instruction} Use these EXACT keys for 14 weeks:
{
  "courseCode":"string","courseTitle":"string",
  "week1_title":"Topic","week1_objectives":"Learning objectives","week1_concepts":"Key concepts","week1_activities":"Activities","week1_questions":"Discussion questions","week1_references":"References",
  "week2_title":"...","week2_objectives":"...","week2_concepts":"...","week2_activities":"...","week2_questions":"...","week2_references":"...",
  ... (continue for week3 through week14)
}
Generate detailed teaching notes for ALL 14 weeks with real academic references.`;

    case "jsu":
      return `${instruction} Use these EXACT keys:
{
  "courseCode":"string","courseTitle":"string","executiveSummary":"paragraph","keyFindings":"bullet points",
  "clo1_id":"CLO1","clo1_statement":"statement","clo1_bloom":"C4 (Cognitive)","clo1_plo":"PLO1","clo1_coverage":"Weeks 1-3: Topics",
  "clo2_id":"CLO2","clo2_statement":"...","clo2_bloom":"...","clo2_plo":"PLO#","clo2_coverage":"...",
  "clo3_id":"CLO3","clo3_statement":"...","clo3_bloom":"...","clo3_plo":"PLO#","clo3_coverage":"...",
  "clo4_id":"CLO4","clo4_statement":"...","clo4_bloom":"...","clo4_plo":"PLO#","clo4_coverage":"...",
  "cloInterpretation":"paragraph interpreting the mapping",
  "assess1_code":"A1","assess1_component":"Assignment","assess1_weight":"20","assess1_basis":"20","assess1_items":"5","assess1_allocation":"4 marks each",
  "assess2_code":"A2","assess2_component":"Case Study","assess2_weight":"20","assess2_basis":"20","assess2_items":"4","assess2_allocation":"5 marks each",
  "assess3_code":"A2P","assess3_component":"Presentation","assess3_weight":"20","assess3_basis":"20","assess3_items":"5","assess3_allocation":"4 marks each",
  "assess4_code":"A3","assess4_component":"Final Assessment","assess4_weight":"40","assess4_basis":"40","assess4_items":"8","assess4_allocation":"5 marks each",
  "coverageAnalysis":"detailed paragraph: CLO1 receives X marks (X%), CLO2 receives Y marks (Y%), etc. State which CLOs are strong/weak.",
  "a1_mapping":"A1 maps to CLO1 (12 marks) and CLO2 (8 marks). Describe the items.",
  "a2_mapping":"A2 maps to CLO3 (8 marks) and CLO4 (12 marks). Describe the items.",
  "a2p_mapping":"A2P maps to CLO1 (20 marks). Describe the items.",
  "a3_mapping":"A3 maps to CLO2 (10 marks), CLO3 (14 marks), CLO4 (16 marks). Describe the items.",
  "clo1_marks":"32","clo2_marks":"18","clo3_marks":"22","clo4_marks":"28",
  "a1_clo1":"12","a1_clo2":"8","a1_clo3":"0","a1_clo4":"0",
  "a2_clo1":"0","a2_clo2":"0","a2_clo3":"8","a2_clo4":"12",
  "a2p_clo1":"20","a2p_clo2":"0","a2p_clo3":"0","a2p_clo4":"0",
  "a3_clo1":"0","a3_clo2":"10","a3_clo3":"14","a3_clo4":"16",
  "keyFindings":"bullet point list of 4-6 key findings about CLO coverage and assessment alignment",
  "conclusion":"summary paragraph with final judgement on assessment suitability",
  "sourceDocuments":"Table 4 document filename and any other source documents used"
}
CRITICAL: You MUST include ALL of these numeric fields — they generate charts:
- clo1_marks through clo4_marks: total weighted marks per CLO (must sum to 100)
- a1_clo1 through a3_clo4: marks per assessment per CLO (4x4 matrix, 16 values)
Calculate these from the assessment structure. Do NOT leave any as the example values — compute real values from the document.`;

    case "cap":
      return `${instruction} Use these EXACT keys (the CAP template only has 3 replaceable fields — the rest is pre-formatted):
{
  "courseCode":"string","courseTitle":"string","courseTitleProper":"Title Case string"
}
Just provide the course code, title, and proper-case title. The CAP template already has the full IUC structure.`;

    case "teaching_activities":
      return `${instruction} Use these EXACT keys:
{
  "courseCode":"string","courseTitle":"string","creditValue":"3","programme":"Master of Business Administration (MBA)",
  "proposalPurpose":"To propose active learning activities","proposalOverview":"paragraph","proposalSummary":"paragraph",
  "priority1":"Authentic workplace challenges","priority2":"Direct CLO-assessment alignment","priority3":"Ethical practice","priority4":"Progressive workflow",
  "benefitEngagement":"description","benefitEvidence":"description","benefitReadiness":"description",
  "rationale":"paragraph",
  "rationale_clo1_id":"CLO1","rationale_clo1_outcome":"statement","rationale_clo1_plo":"PLO1","rationale_clo1_implication":"what students do",
  "rationale_clo2_id":"CLO2","rationale_clo2_outcome":"...","rationale_clo2_plo":"PLO#","rationale_clo2_implication":"...",
  "rationale_clo3_id":"CLO3","rationale_clo3_outcome":"...","rationale_clo3_plo":"PLO#","rationale_clo3_implication":"...",
  "rationale_clo4_id":"CLO4","rationale_clo4_outcome":"...","rationale_clo4_plo":"PLO#","rationale_clo4_implication":"...",
  "gap1_area":"Weekly activities","gap1_observation":"observation","gap1_improvement":"recommendation",
  "gap2_area":"Theory-to-practice","gap2_observation":"...","gap2_improvement":"...",
  "gap3_area":"Assessment progression","gap3_observation":"...","gap3_improvement":"...",
  "gap4_area":"Ethical evidence","gap4_observation":"...","gap4_improvement":"...",
  "gap5_area":"Leadership evidence","gap5_observation":"...","gap5_improvement":"...",
  "activityMatrix":"1. Diagnose | 2. Apply | 3. Exercise | 4. Recommend","classStructure":"20-30-50-20 format",
  "wa1_topic":"Week 1 topic/CLO","wa1_activity":"Named activity with description","wa1_evidence":"Specific deliverable","wa1_tool":"Canvas/slides",
  "wa2_topic":"...","wa2_activity":"...","wa2_evidence":"...","wa2_tool":"...",
  ... (continue wa3 through wa14)
  "face_to_face_hours":"42","independent_hours":"68","assessment_hours":"10"
}
Generate for ALL 14 weeks with specific named activities.`;

    case "cqi":
      return `${instruction} Use these EXACT keys:
{
  "courseCode":"string","courseTitle":"string",
  "assessmentStructure":"A1 20% | A2 20% | A2P 20% | A3 40%","cohortSize":"25","reportingBasis":"Approved CLO-PLO mapping",
  "cqiBenchmark":"65% CLO attainment; 75% criterion threshold","reportDate":"2 December 2026",
  "classMean":"78.5%","passRate":"96%","closAttained":"4","studentCount":"25","cqiPriorities":"paragraph",
  "cqi_clo1_id":"CLO1","cqi_clo1_statement":"statement","cqi_clo1_plo":"PLO1","cqi_clo1_coverage":"32%","cqi_clo1_interpretation":"Strong",
  "cqi_clo2_id":"CLO2","cqi_clo2_statement":"...","cqi_clo2_plo":"PLO#","cqi_clo2_coverage":"...","cqi_clo2_interpretation":"...",
  "cqi_clo3_id":"CLO3","cqi_clo3_statement":"...","cqi_clo3_plo":"PLO#","cqi_clo3_coverage":"...","cqi_clo3_interpretation":"...",
  "cqi_clo4_id":"CLO4","cqi_clo4_statement":"...","cqi_clo4_plo":"PLO#","cqi_clo4_coverage":"...","cqi_clo4_interpretation":"...",
  "student1_name":"Student 1","student1_a1":"18","student1_a2":"16","student1_a2p":"16","student1_a3":"32","student1_total":"82","student1_band":"Excellent",
  "student2_name":"Student 2","student2_a1":"...","student2_a2":"...","student2_a2p":"...","student2_a3":"...","student2_total":"...","student2_band":"...",
  "student3_name":"...","student3_a1":"...","student3_a2":"...","student3_a2p":"...","student3_a3":"...","student3_total":"...","student3_band":"...",
  "student4_name":"...","student4_a1":"...","student4_a2":"...","student4_a2p":"...","student4_a3":"...","student4_total":"...","student4_band":"...",
  "student5_name":"...","student5_a1":"...","student5_a2":"...","student5_a2p":"...","student5_a3":"...","student5_total":"...","student5_band":"...",
  "classAvg_label":"Class Average","classAvg_a1":"16.5","classAvg_a2":"16.5","classAvg_a2p":"16.0","classAvg_a3":"31.25","classAvg_total":"80.25","classAvg_band":"Excellent",
  "att_clo1_id":"CLO1","att_clo1_plo":"PLO1","att_clo1_attainment":"80.94%","att_clo1_benchmark":"65%","att_clo1_status":"Attained","att_clo1_interpretation":"Strong",
  "att_clo2_id":"CLO2","att_clo2_plo":"...","att_clo2_attainment":"...","att_clo2_benchmark":"65%","att_clo2_status":"...","att_clo2_interpretation":"...",
  "att_clo3_id":"CLO3","att_clo3_plo":"...","att_clo3_attainment":"...","att_clo3_benchmark":"65%","att_clo3_status":"...","att_clo3_interpretation":"...",
  "att_clo4_id":"CLO4","att_clo4_plo":"...","att_clo4_attainment":"...","att_clo4_benchmark":"65%","att_clo4_status":"...","att_clo4_interpretation":"...",
  "rubricFindings":"Findings per assessment criterion with attainment % and interpretation",
  "action1_finding":"finding","action1_action":"action/owner","action1_evidence":"due date","action1_review":"verification",
  "action2_finding":"...","action2_action":"...","action2_evidence":"...","action2_review":"...",
  "action3_finding":"...","action3_action":"...","action3_evidence":"...","action3_review":"...",
  "action4_finding":"...","action4_action":"...","action4_evidence":"...","action4_review":"...",
  "action5_finding":"...","action5_action":"...","action5_evidence":"...","action5_review":"..."
}
Generate with REALISTIC sample student data (4-5 students). Use 65% CLO benchmark.`;

    default:
      return `${instruction} Respond with structured JSON data for the requested document.`;
  }
}

/**
 * For document types that need a second LLM call (too many keys for one response).
 * Returns null if no second call is needed.
 */
export function getJsonPromptPart2(docType: string): string | null {
  const instruction = "You MUST respond with ONLY a valid JSON object. No explanation, no markdown, no code blocks. Just the JSON.";

  switch (docType) {
    case "lesson_plan":
      return `${instruction} This is PART 2: assessment summary and briefs 1-2 with rubrics.
{
  "assess1_name":"Assignment","assess1_weight":"20%","assess1_submission":"Week 5","assess1_clo":"CLO1, CLO2","assess1_mode":"Individual written",
  "assess2_name":"Presentation","assess2_weight":"20%","assess2_submission":"Week 8","assess2_clo":"CLO1","assess2_mode":"Oral",
  "assess3_name":"Case Study","assess3_weight":"20%","assess3_submission":"Week 11","assess3_clo":"CLO3, CLO4","assess3_mode":"Written",
  "assess4_name":"Final Assessment","assess4_weight":"40%","assess4_submission":"Week 14","assess4_clo":"CLO2,CLO3,CLO4","assess4_mode":"Written",
  "brief1_course":"CODE - Title","brief1_assessment":"Assignment","brief1_weighting":"20%","brief1_submission":"Week 5","brief1_clo":"CLO1,CLO2","brief1_mode":"Individual",
  "brief1_purpose":"paragraph describing assessment purpose","brief1_requirements":"2000 words, APA format","brief1_evidence":"what evidence of CLO attainment",
  "brief1_rubric1_criterion":"Understanding","brief1_rubric1_weight":"33%","brief1_rubric1_excellent":"Comprehensive and accurate understanding","brief1_rubric1_good":"Accurate interpretation","brief1_rubric1_satisfactory":"Adequate understanding","brief1_rubric1_weak":"Limited understanding",
  "brief1_rubric2_criterion":"Application","brief1_rubric2_weight":"34%","brief1_rubric2_excellent":"Highly effective application","brief1_rubric2_good":"Good application of theories","brief1_rubric2_satisfactory":"Basic application","brief1_rubric2_weak":"Minimal application",
  "brief1_rubric3_criterion":"Evidence","brief1_rubric3_weight":"33%","brief1_rubric3_excellent":"Extensive, well-supported evidence","brief1_rubric3_good":"Well-supported evidence","brief1_rubric3_satisfactory":"Sufficient evidence","brief1_rubric3_weak":"Insufficient evidence",
  "brief2_course":"CODE - Title","brief2_assessment":"Presentation","brief2_weighting":"20%","brief2_submission":"Week 8","brief2_clo":"CLO1","brief2_mode":"Group",
  "brief2_purpose":"paragraph","brief2_requirements":"15-min presentation with slides","brief2_evidence":"evidence description",
  "brief2_rubric1_criterion":"Content Mastery","brief2_rubric1_weight":"33%","brief2_rubric1_excellent":"comprehensive","brief2_rubric1_good":"accurate","brief2_rubric1_satisfactory":"adequate","brief2_rubric1_weak":"limited",
  "brief2_rubric2_criterion":"Delivery","brief2_rubric2_weight":"34%","brief2_rubric2_excellent":"engaging","brief2_rubric2_good":"clear","brief2_rubric2_satisfactory":"acceptable","brief2_rubric2_weak":"poor",
  "brief2_rubric3_criterion":"Visual Aids","brief2_rubric3_weight":"33%","brief2_rubric3_excellent":"professional","brief2_rubric3_good":"effective","brief2_rubric3_satisfactory":"basic","brief2_rubric3_weak":"ineffective"
}
Generate assessments and briefs 1-2 based on the course document. Use REAL rubric descriptions.`;

    default:
      return null;
  }
}

/**
 * Third LLM call for document types that need it (briefs 3-4).
 */
export function getJsonPromptPart3(docType: string): string | null {
  const instruction = "You MUST respond with ONLY a valid JSON object. No explanation, no markdown, no code blocks. Just the JSON.";

  switch (docType) {
    case "lesson_plan":
      return `${instruction} This is PART 3: assessment briefs 3-4 with rubrics.
{
  "brief3_course":"CODE - Title","brief3_assessment":"Case Study","brief3_weighting":"20%","brief3_submission":"Week 11","brief3_clo":"CLO3,CLO4","brief3_mode":"Group",
  "brief3_purpose":"paragraph","brief3_requirements":"3000 words, group of 4-5","brief3_evidence":"evidence description",
  "brief3_rubric1_criterion":"Analysis","brief3_rubric1_weight":"33%","brief3_rubric1_excellent":"thorough critical analysis","brief3_rubric1_good":"sound analysis","brief3_rubric1_satisfactory":"basic analysis","brief3_rubric1_weak":"superficial analysis",
  "brief3_rubric2_criterion":"Application","brief3_rubric2_weight":"34%","brief3_rubric2_excellent":"highly effective","brief3_rubric2_good":"effective","brief3_rubric2_satisfactory":"adequate","brief3_rubric2_weak":"minimal",
  "brief3_rubric3_criterion":"Recommendations","brief3_rubric3_weight":"33%","brief3_rubric3_excellent":"innovative and feasible","brief3_rubric3_good":"practical","brief3_rubric3_satisfactory":"reasonable","brief3_rubric3_weak":"vague",
  "brief4_course":"CODE - Title","brief4_assessment":"Final Assessment","brief4_weighting":"40%","brief4_submission":"Week 14","brief4_clo":"CLO2,CLO3,CLO4","brief4_mode":"Individual",
  "brief4_purpose":"paragraph","brief4_requirements":"3-hour exam, open book","brief4_evidence":"evidence description",
  "brief4_rubric1_criterion":"Knowledge","brief4_rubric1_weight":"33%","brief4_rubric1_excellent":"comprehensive knowledge","brief4_rubric1_good":"accurate knowledge","brief4_rubric1_satisfactory":"adequate knowledge","brief4_rubric1_weak":"limited knowledge",
  "brief4_rubric2_criterion":"Application","brief4_rubric2_weight":"34%","brief4_rubric2_excellent":"sophisticated application","brief4_rubric2_good":"competent application","brief4_rubric2_satisfactory":"basic application","brief4_rubric2_weak":"weak application",
  "brief4_rubric3_criterion":"Critical Thinking","brief4_rubric3_weight":"33%","brief4_rubric3_excellent":"excellent critical evaluation","brief4_rubric3_good":"good evaluation","brief4_rubric3_satisfactory":"some evaluation","brief4_rubric3_weak":"minimal evaluation"
}
Generate briefs 3-4 based on the course document. Use REAL rubric descriptions specific to this course.`;

    default:
      return null;
  }
}

export function parseLlmJson(response: string): Record<string, unknown> | null {
  let cleaned = response.trim();
  if (cleaned.startsWith("```json")) cleaned = cleaned.slice(7);
  else if (cleaned.startsWith("```")) cleaned = cleaned.slice(3);
  if (cleaned.endsWith("```")) cleaned = cleaned.slice(0, -3);
  cleaned = cleaned.trim();

  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end === -1) return null;

  try {
    return JSON.parse(cleaned.slice(start, end + 1));
  } catch {
    return null;
  }
}
