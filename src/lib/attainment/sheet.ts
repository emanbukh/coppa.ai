import { emptyHistogram, type CloAggregate } from "./model";

export interface ParsedSheet {
  aggregates: CloAggregate[];
  students: number;
  errors: string[];
  warnings: string[];
}

const MAX_ROWS = 5000;

/** Parse a score cell: number, "85", "85%", "85.5" → 0..100; blank → null (not assessed). */
export function parseScore(value: unknown): number | null | "invalid" {
  if (value === null || value === undefined) return null;
  if (typeof value === "string" && value.trim() === "") return null;
  if (typeof value === "string" && /^(-|n\/?a|tiada)$/i.test(value.trim())) return null;
  const num = typeof value === "number" ? value : Number(String(value).trim().replace(/%$/, "").trim());
  if (!Number.isFinite(num) || num < 0 || num > 100) return "invalid";
  return num;
}

/**
 * Parse the coursefile.ai attainment template: header row = [label, CLO1, CLO2, …]; one row per student.
 * Student labels are ignored and never returned (privacy: only aggregates leave this function).
 */
export function parseAttainmentRows(rows: unknown[][], courseClos: string[]): ParsedSheet {
  const errors: string[] = [];
  const warnings: string[] = [];
  const [header, ...body] = rows;
  if (!header) return { aggregates: [], students: 0, errors: ["The sheet is empty."], warnings };

  const columns: Array<{ index: number; code: string }> = [];
  const seen = new Set<string>();
  header.forEach((cell, index) => {
    if (index === 0) return;
    const code = String(cell ?? "").trim().toUpperCase().replace(/\s+/g, "");
    if (!code) return;
    if (!/^CLO\d{1,3}$/.test(code)) errors.push(`Column ${index + 1} heading "${String(cell)}" is not a CLO code.`);
    else if (!courseClos.includes(code)) errors.push(`${code} is not a CLO of this course.`);
    else if (seen.has(code)) errors.push(`${code} appears more than once.`);
    else {
      seen.add(code);
      columns.push({ index, code });
    }
  });
  if (columns.length === 0 && errors.length === 0) errors.push("No CLO columns found. Use the downloaded template.");
  for (const clo of courseClos) if (!seen.has(clo)) warnings.push(`${clo} has no column; it will show as no data.`);
  if (body.length > MAX_ROWS) errors.push(`At most ${MAX_ROWS} student rows are supported.`);
  if (errors.length > 0) return { aggregates: [], students: 0, errors, warnings };

  const aggs = new Map(columns.map((c) => [c.code, { code: c.code, assessed: 0, scoreSum: 0, histogram: emptyHistogram() }]));
  let students = 0;
  body.forEach((row, r) => {
    const cells = columns.map((c) => ({ code: c.code, score: parseScore(row[c.index]) }));
    if (cells.every((c) => c.score === null)) return; // blank row
    students += 1;
    for (const { code, score } of cells) {
      if (score === "invalid") {
        errors.push(`Row ${r + 2}, ${code}: scores must be numbers from 0 to 100.`);
        continue;
      }
      if (score === null) continue;
      const agg = aggs.get(code)!;
      agg.assessed += 1;
      agg.scoreSum += score;
      agg.histogram[Math.min(100, Math.max(0, Math.round(score)))]! += 1;
    }
  });
  if (errors.length > 20) errors.splice(20, errors.length - 20, `…and more invalid scores.`);
  if (students === 0 && errors.length === 0) errors.push("No student scores found.");
  return { aggregates: errors.length ? [] : [...aggs.values()].map((a) => ({ ...a, scoreSum: Math.round(a.scoreSum * 100) / 100 })), students, errors, warnings };
}
