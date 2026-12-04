import { describe, it, expect } from "vitest";
import { runCodeChecks } from "../index";

describe("runCodeChecks", () => {
  it("flags empty required fields", () => {
    const result = runCodeChecks("jsu", {
      executiveSummary: "",
      keyFindings: "",
      cloInterpretation: "",
      coverageAnalysis: "",
      conclusion: "",
    });
    expect(result.valid).toBe(false);
    expect(result.issues.some((i) => i.issue === "empty")).toBe(true);
    expect(result.issues.find((i) => i.field === "executiveSummary")?.issue).toBe("empty");
  });

  it("flags fields below minWords", () => {
    const shortText = "This is too short.";
    const result = runCodeChecks("jsu", {
      executiveSummary: shortText,
      keyFindings: "line1\nline2\nline3\nline4\nline5\nline6",
      cloInterpretation: shortText,
      coverageAnalysis: shortText,
      conclusion: shortText,
    });
    expect(result.valid).toBe(false);
    const esSummaryIssue = result.issues.find((i) => i.field === "executiveSummary");
    expect(esSummaryIssue?.issue).toBe("too_short");
    expect(esSummaryIssue?.required).toBe(80);
    expect(esSummaryIssue?.actual).toBeLessThan(80);
  });

  it("flags keyFindings below minItems (6)", () => {
    const enoughWords = "word ".repeat(100).trim();
    const result = runCodeChecks("jsu", {
      executiveSummary: enoughWords,
      keyFindings: "finding one\nfinding two\nfinding three",
      cloInterpretation: enoughWords,
      coverageAnalysis: enoughWords,
      conclusion: enoughWords,
    });
    expect(result.valid).toBe(false);
    const kfIssue = result.issues.find((i) => i.field === "keyFindings");
    expect(kfIssue?.issue).toBe("too_few_items");
    expect(kfIssue?.required).toBe(6);
    expect(kfIssue?.actual).toBe(3);
  });

  it("passes when all requirements met", () => {
    const enoughWords = "word ".repeat(130).trim();
    const result = runCodeChecks("jsu", {
      executiveSummary: enoughWords,
      keyFindings: "finding one\nfinding two\nfinding three\nfinding four\nfinding five\nfinding six",
      cloInterpretation: enoughWords,
      coverageAnalysis: enoughWords,
      conclusion: enoughWords,
    });
    expect(result.valid).toBe(true);
    expect(result.issues).toHaveLength(0);
  });

  it("returns valid for doc types with no depth requirements (e.g. 'cap')", () => {
    const result = runCodeChecks("cap", { someField: "some value" });
    expect(result.valid).toBe(true);
    expect(result.issues).toHaveLength(0);
  });
});
