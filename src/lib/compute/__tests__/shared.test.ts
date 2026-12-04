import { describe, it, expect } from "vitest";
import { computeSharedFields } from "../shared";

describe("computeSharedFields", () => {
  const baseMetadata = {
    fileName: "COPPA_BIS2234_2024.docx",
    date: new Date(2026, 11, 4), // 4 December 2026 (month is 0-indexed)
  };

  it("formats reportDate as human-readable en-GB date", () => {
    const result = computeSharedFields({}, baseMetadata);
    expect(result.reportDate).toBe("4 December 2026");
  });

  it("sets sourceDocuments from fileName", () => {
    const result = computeSharedFields({}, baseMetadata);
    expect(result.sourceDocuments).toBe("COPPA_BIS2234_2024.docx");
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
    const result = computeSharedFields(extracted, baseMetadata);
    expect(result.assessmentStructure).toBe("A1 20% | A2 20% | A2P 20% | A3 40%");
  });

  it("sets assessmentStructure to empty string when assessments array is absent", () => {
    const result = computeSharedFields({}, baseMetadata);
    expect(result.assessmentStructure).toBe("");
  });

  it("sets assessmentStructure to empty string when assessments array is empty", () => {
    const result = computeSharedFields({ assessments: [] }, baseMetadata);
    expect(result.assessmentStructure).toBe("");
  });

  it("reportingBasis is the constant string", () => {
    const result = computeSharedFields({}, baseMetadata);
    expect(result.reportingBasis).toBe(
      "Approved lesson plan and complete assessment documents",
    );
  });

  it("passes through semester when present", () => {
    const result = computeSharedFields({ semester: 2 }, baseMetadata);
    expect(result.semester).toBe("2");
  });

  it("defaults semester to empty string when missing", () => {
    const result = computeSharedFields({}, baseMetadata);
    expect(result.semester).toBe("");
  });

  it("passes through lecturer when present", () => {
    const result = computeSharedFields(
      { lecturer: "Dr. Ahmad Fauzi" },
      baseMetadata,
    );
    expect(result.lecturer).toBe("Dr. Ahmad Fauzi");
  });

  it("defaults lecturer to empty string when missing", () => {
    const result = computeSharedFields({}, baseMetadata);
    expect(result.lecturer).toBe("");
  });
});
