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

    const computed = computeDocumentData("jsu", extracted, { fileName: "test.pdf", date: new Date("2026-12-04") });
    expect(computed.clo1_marks).toBe("32");
    expect(computed.a1_clo1).toBe("12");
    expect(computed.assessmentStructure).toBe("A1 20% | A2 20% | A2P 20% | A3 40%");
    expect(computed.reportDate).toBe("4 December 2026");

    // With mock analysis data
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

  it("validation catches thin JSU fields", () => {
    const result = runCodeChecks("jsu", { executiveSummary: "Too short.", keyFindings: "one" });
    expect(result.valid).toBe(false);
    expect(result.issues.length).toBeGreaterThan(0);
  });

  it("returns no schema for unknown doc type", () => {
    expect(getExtractSchema("nonexistent")).toBeNull();
  });
});
