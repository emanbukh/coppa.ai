import { describe, it, expect } from "vitest";
import { computeJsuData } from "../jsu";

const sampleExtracted = {
  assessments: [
    { code: "A1", weight: 20, basis: 20, items: 5, clo_mapping: { CLO1: 12, CLO2: 8 } },
    { code: "A2", weight: 20, basis: 20, items: 4, clo_mapping: { CLO3: 8, CLO4: 12 } },
    { code: "A2P", weight: 20, basis: 20, items: 7, clo_mapping: { CLO1: 20 } },
    { code: "A3", weight: 40, basis: 200, items: 16, clo_mapping: { CLO2: 10, CLO3: 14, CLO4: 16 } },
  ],
};

describe("computeJsuData", () => {
  it("produces matrix values for each assessment × CLO", () => {
    const result = computeJsuData(sampleExtracted);

    // A1: CLO1=12, CLO2=8, CLO3 and CLO4 empty
    expect(result.a1_clo1).toBe("12");
    expect(result.a1_clo2).toBe("8");
    expect(result.a1_clo3).toBe("");
    expect(result.a1_clo4).toBe("");

    // A2: CLO3=8, CLO4=12
    expect(result.a2_clo1).toBe("");
    expect(result.a2_clo2).toBe("");
    expect(result.a2_clo3).toBe("8");
    expect(result.a2_clo4).toBe("12");

    // A2P: CLO1=20
    expect(result.a2p_clo1).toBe("20");
    expect(result.a2p_clo2).toBe("");
    expect(result.a2p_clo3).toBe("");
    expect(result.a2p_clo4).toBe("");

    // A3: CLO2=10, CLO3=14, CLO4=16
    expect(result.a3_clo1).toBe("");
    expect(result.a3_clo2).toBe("10");
    expect(result.a3_clo3).toBe("14");
    expect(result.a3_clo4).toBe("16");
  });

  it("computes correct CLO totals: 32, 18, 22, 28", () => {
    const result = computeJsuData(sampleExtracted);

    // CLO1: 12 (A1) + 20 (A2P) = 32
    expect(result.clo1_marks).toBe("32");
    // CLO2: 8 (A1) + 10 (A3) = 18
    expect(result.clo2_marks).toBe("18");
    // CLO3: 8 (A2) + 14 (A3) = 22
    expect(result.clo3_marks).toBe("22");
    // CLO4: 12 (A2) + 16 (A3) = 28
    expect(result.clo4_marks).toBe("28");
  });

  it("totals across all CLOs sum to 100", () => {
    const result = computeJsuData(sampleExtracted);
    const total =
      Number(result.clo1_marks) +
      Number(result.clo2_marks) +
      Number(result.clo3_marks) +
      Number(result.clo4_marks);
    expect(total).toBe(100);
  });

  it("computes share percentages that sum to 100%", () => {
    const result = computeJsuData(sampleExtracted);
    // 32/100=32%, 18/100=18%, 22/100=22%, 28/100=28%
    expect(result.clo1_share).toBe("32%");
    expect(result.clo2_share).toBe("18%");
    expect(result.clo3_share).toBe("22%");
    expect(result.clo4_share).toBe("28%");

    const totalShare =
      parseInt(result.clo1_share!) +
      parseInt(result.clo2_share!) +
      parseInt(result.clo3_share!) +
      parseInt(result.clo4_share!);
    expect(totalShare).toBe(100);
  });

  it("assigns emphasis labels correctly", () => {
    const result = computeJsuData(sampleExtracted);
    // equal share = 100 / 4 = 25
    // CLO1=32 >= 25 → Strong, CLO2=18 < 25 → Adequate,
    // CLO3=22 < 25 → Adequate, CLO4=28 >= 25 → Strong
    expect(result.clo1_emphasis).toBe("Strong emphasis");
    expect(result.clo2_emphasis).toBe("Adequate emphasis");
    expect(result.clo3_emphasis).toBe("Adequate emphasis");
    expect(result.clo4_emphasis).toBe("Strong emphasis");
  });

  it("sets raw values equal to marks", () => {
    const result = computeJsuData(sampleExtracted);
    expect(result.clo1_raw).toBe(result.clo1_marks);
    expect(result.clo2_raw).toBe(result.clo2_marks);
    expect(result.clo3_raw).toBe(result.clo3_marks);
    expect(result.clo4_raw).toBe(result.clo4_marks);
  });

  it("handles empty assessments gracefully", () => {
    const result = computeJsuData({ assessments: [] });
    expect(result.clo1_marks).toBe("0");
    expect(result.a1_clo1).toBe("");
  });
});
