import { describe, it, expect } from "vitest";
import { getChartDefinitions } from "../templates";

describe("getChartDefinitions", () => {
  it("returns 2 charts for jsu", () => {
    const defs = getChartDefinitions("jsu");
    expect(defs).toHaveLength(2);
    expect(defs[0]!.placeholder).toBe("chart_assessment_clo_matrix");
    expect(defs[1]!.placeholder).toBe("chart_clo_distribution");
  });

  it("returns 2 charts for cqi", () => {
    expect(getChartDefinitions("cqi")).toHaveLength(2);
  });

  it("returns 1 chart for cap", () => {
    expect(getChartDefinitions("cap")).toHaveLength(1);
  });

  it("returns 1 chart for table4", () => {
    expect(getChartDefinitions("table4")).toHaveLength(1);
  });

  it("returns 1 chart for lesson_plan", () => {
    expect(getChartDefinitions("lesson_plan")).toHaveLength(1);
  });

  it("returns 1 chart for teaching_activities", () => {
    expect(getChartDefinitions("teaching_activities")).toHaveLength(1);
  });

  it("returns empty for teaching_notes", () => {
    expect(getChartDefinitions("teaching_notes")).toHaveLength(0);
  });

  it("returns empty for unknown type", () => {
    expect(getChartDefinitions("nonexistent")).toHaveLength(0);
  });
});

describe("JSU chart builders", () => {
  const defs = getChartDefinitions("jsu");

  it("assessment matrix returns config when data present", () => {
    const data: Record<string, string> = {
      a1_clo1: "12", a1_clo2: "8", a1_clo3: "0", a1_clo4: "0",
      a2_clo1: "0", a2_clo2: "0", a2_clo3: "8", a2_clo4: "12",
      a2p_clo1: "20", a2p_clo2: "0", a2p_clo3: "0", a2p_clo4: "0",
      a3_clo1: "0", a3_clo2: "10", a3_clo3: "14", a3_clo4: "16",
    };
    const config = defs[0]!.build(data);
    expect(config).not.toBeNull();
    expect((config!.chart as any).type).toBe("horizontalBar");
  });

  it("assessment matrix returns null when data missing", () => {
    const config = defs[0]!.build({});
    expect(config).toBeNull();
  });

  it("CLO distribution returns config with correct data", () => {
    const data: Record<string, string> = {
      clo1_marks: "32", clo2_marks: "18", clo3_marks: "22", clo4_marks: "28",
    };
    const config = defs[1]!.build(data);
    expect(config).not.toBeNull();
    const dataset = ((config!.chart as any).data as any).datasets[0];
    expect(dataset.data).toEqual([32, 18, 22, 28]);
  });

  it("CLO distribution returns null when data missing", () => {
    expect(defs[1]!.build({})).toBeNull();
  });
});

describe("CQI chart builders", () => {
  const defs = getChartDefinitions("cqi");

  it("attainment chart builds with percentage data", () => {
    const data: Record<string, string> = {
      att_clo1_attainment: "80.9%", att_clo2_attainment: "55.2%",
      att_clo3_attainment: "72.0%", att_clo4_attainment: "81.5%",
    };
    const config = defs[0]!.build(data);
    expect(config).not.toBeNull();
  });

  it("action status returns null when no actions", () => {
    expect(defs[1]!.build({})).toBeNull();
  });
});

describe("Table 4 credit hours", () => {
  const defs = getChartDefinitions("table4");

  it("filters out zero segments", () => {
    const data: Record<string, string> = {
      lecture_hours: "28", tutorial_hours: "14",
      practical_hours: "0", self_study_hours: "78",
    };
    const config = defs[0]!.build(data);
    expect(config).not.toBeNull();
    const labels = ((config!.chart as any).data as any).labels;
    expect(labels).not.toContain("Practical");
    expect(labels).toContain("Lecture");
  });
});

describe("Lesson plan coverage", () => {
  const defs = getChartDefinitions("lesson_plan");

  it("returns null with fewer than 4 weeks", () => {
    const data: Record<string, string> = { week1_clo: "CLO1", week2_clo: "CLO2" };
    expect(defs[0]!.build(data)).toBeNull();
  });

  it("returns config with enough weeks", () => {
    const data: Record<string, string> = {};
    for (let w = 1; w <= 14; w++) {
      data[`week${w}_clo`] = `CLO${((w - 1) % 4) + 1}`;
    }
    const config = defs[0]!.build(data);
    expect(config).not.toBeNull();
  });
});

describe("Teaching activities SLT", () => {
  const defs = getChartDefinitions("teaching_activities");

  it("returns config when data present", () => {
    const data: Record<string, string> = {
      face_to_face_hours: "42", independent_hours: "68", assessment_hours: "10",
    };
    const config = defs[0]!.build(data);
    expect(config).not.toBeNull();
  });

  it("returns null when all zero", () => {
    const data: Record<string, string> = {
      face_to_face_hours: "0", independent_hours: "0", assessment_hours: "0",
    };
    expect(defs[0]!.build(data)).toBeNull();
  });
});
