interface Assessment {
  code: string;
  weight: number;
  basis: number;
  items: number;
  clo_mapping: Record<string, number>;
}

const ASSESSMENT_CODES = ["A1", "A2", "A2P", "A3"] as const;
const CLO_KEYS = ["CLO1", "CLO2", "CLO3", "CLO4"] as const;

export function computeJsuData(
  extracted: Record<string, unknown>,
): Record<string, string> {
  const assessments = (extracted.assessments as Assessment[]) ?? [];

  // Build a lookup map from code -> assessment
  const assessmentMap = new Map<string, Assessment>();
  for (const a of assessments) {
    assessmentMap.set(a.code, a);
  }

  const result: Record<string, string> = {};

  // Build the mark matrix: for each assessment code × CLO
  for (const code of ASSESSMENT_CODES) {
    const prefix = code.toLowerCase(); // A1→a1, A2→a2, A2P→a2p, A3→a3
    const assessment = assessmentMap.get(code);
    for (const clo of CLO_KEYS) {
      const cloSuffix = clo.toLowerCase(); // CLO1→clo1
      const key = `${prefix}_${cloSuffix}`;
      if (assessment && assessment.clo_mapping[clo] !== undefined) {
        result[key] = String(assessment.clo_mapping[clo]);
      } else {
        result[key] = "";
      }
    }
  }

  // Compute CLO totals (sum across all assessments for each CLO)
  const cloTotals: Record<string, number> = {};
  for (const clo of CLO_KEYS) {
    let total = 0;
    for (const a of assessments) {
      if (a.clo_mapping[clo] !== undefined) {
        total += a.clo_mapping[clo];
      }
    }
    cloTotals[clo] = total;
  }

  const grandTotal = Object.values(cloTotals).reduce((sum, v) => sum + v, 0);
  const equalShare = grandTotal > 0 ? grandTotal / CLO_KEYS.length : 0;

  for (const clo of CLO_KEYS) {
    const cloSuffix = clo.toLowerCase();
    const marks = cloTotals[clo]!;
    const sharePercent =
      grandTotal > 0 ? Math.round((marks / grandTotal) * 100) : 0;

    result[`${cloSuffix}_marks`] = String(marks);
    result[`${cloSuffix}_share`] = `${sharePercent}%`;
    result[`${cloSuffix}_emphasis`] =
      marks >= equalShare ? "Strong emphasis" : "Adequate emphasis";
    result[`${cloSuffix}_raw`] = String(marks);
  }

  return result;
}
