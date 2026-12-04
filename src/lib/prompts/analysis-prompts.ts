import { readFileSync } from "fs";
import { join } from "path";

export interface FieldRequirement {
  minWords?: number;
  minItems?: number;
  description: string;
}

export const DEPTH_REQUIREMENTS: Record<string, Record<string, FieldRequirement>> = {
  jsu: {
    executiveSummary: {
      minWords: 80,
      description:
        "2 paragraphs: (1) what this evaluates, (2) conclusion with CLO marks",
    },
    keyFindings: {
      minItems: 6,
      description:
        "6 bullet points: mapping completeness, assessment balance, strongest/weakest coverage, indirect gaps, A3 normalisation",
    },
    cloInterpretation: {
      minWords: 60,
      description: "Interpret each CLO's coverage and assessment alignment",
    },
    coverageAnalysis: {
      minWords: 100,
      description:
        "each CLO's marks and %, strong/adequate, CQI recommendation",
    },
    conclusion: {
      minWords: 120,
      description: "3 paragraphs: suitability, findings, CQI actions",
    },
  },
  cqi: {
    cqiPriorities: {
      minWords: 80,
      description: "Prioritised CQI actions with rationale and timelines",
    },
    rubricFindings: {
      minWords: 100,
      description: "Rubric quality findings with evidence and improvement recommendations",
    },
  },
  lesson_plan: {
    synopsis: {
      minWords: 80,
      description: "Course synopsis covering scope, objectives, and learning approach",
    },
  },
};

const FEW_SHOT_FILES: Record<string, string> = {
  jsu: "mba1113-jsu.json",
  cqi: "mba1113-cqi.json",
  lesson_plan: "mba1113-lesson.json",
};

function loadFewShotExample(docType: string): string {
  const fileName = FEW_SHOT_FILES[docType];
  if (!fileName) return "";
  try {
    const filePath = join(
      process.cwd(),
      "src",
      "lib",
      "prompts",
      "few-shot",
      fileName,
    );
    const raw = readFileSync(filePath, "utf-8");
    return raw;
  } catch {
    return "";
  }
}

function formatDepthRequirements(docType: string): string {
  const requirements = DEPTH_REQUIREMENTS[docType];
  if (!requirements) return "";

  const lines: string[] = [];
  for (const [field, req] of Object.entries(requirements)) {
    const constraints: string[] = [];
    if (req.minWords !== undefined) {
      constraints.push(`min ${req.minWords} words`);
    }
    if (req.minItems !== undefined) {
      constraints.push(`min ${req.minItems} items`);
    }
    const constraintStr = constraints.length > 0 ? ` [${constraints.join(", ")}]` : "";
    lines.push(`- **${field}**${constraintStr}: ${req.description}`);
  }
  return lines.join("\n");
}

export function buildAnalysisPrompt(
  docType: string,
  extractedData: Record<string, unknown>,
  computedData: Record<string, unknown>
): string {
  const fewShotExample = loadFewShotExample(docType);
  const depthRequirementsText = formatDepthRequirements(docType);

  const parts: string[] = [];

  parts.push("## Extracted Document Data");
  parts.push("```json");
  parts.push(JSON.stringify(extractedData, null, 2));
  parts.push("```");

  if (Object.keys(computedData).length > 0) {
    parts.push("\n## Computed Data");
    parts.push("```json");
    parts.push(JSON.stringify(computedData, null, 2));
    parts.push("```");
  }

  if (fewShotExample) {
    parts.push("\n## Example Output (Few-Shot Reference)");
    parts.push(
      "Use this example as a reference for format, tone, and depth. Do NOT copy content — generate original analysis based on the data above."
    );
    parts.push("```json");
    parts.push(fewShotExample);
    parts.push("```");
  }

  if (depthRequirementsText) {
    parts.push("\n## Depth Requirements");
    parts.push(
      "Each field below MUST meet the minimum length and content requirements:"
    );
    parts.push(depthRequirementsText);
  }

  parts.push("\n## Verification Checklist");
  parts.push(
    "Before finalising your response, verify that your output satisfies ALL of the following:"
  );
  parts.push(
    '- [ ] Every field meets its minimum word count or item count specified above'
  );
  parts.push(
    '- [ ] MQA terminology is used throughout: CQI, PLO, CLO, MQF, action plan, stakeholder feedback, evidence-based'
  );
  parts.push(
    '- [ ] All numbers, percentages, and mark allocations are taken from the extracted/computed data — no invented figures'
  );
  parts.push(
    '- [ ] Every conclusion section contains a concrete action plan'
  );
  parts.push(
    '- [ ] Language is formal academic English appropriate for accreditation documentation'
  );

  return parts.join("\n");
}
