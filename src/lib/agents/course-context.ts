export interface CourseContextData {
  code: string;
  name: string;
  credits: number | null;
  programme: { code: string; name: string } | null;
  clos: Array<{ code: string; statement: string; level: string | null; plos: string[] }>;
  plos: Array<{ code: string; statement: string }>;
  /** Latest imported attainment, already formatted (facts only). */
  attainmentSummary?: string | null;
}

/** Plain-text course context for agent prompts. Only facts stored in coursefile.ai — nothing inferred. */
export function formatCourseContext(c: CourseContextData): string {
  const lines = [
    `Course: ${c.code} — ${c.name}`,
    `Credits: ${c.credits ?? "not recorded"}`,
    `Programme: ${c.programme ? `${c.programme.code} — ${c.programme.name}` : "not assigned"}`,
  ];
  if (c.clos.length > 0) {
    lines.push("Course learning outcomes:");
    for (const clo of c.clos) {
      lines.push(`- ${clo.code}${clo.level ? ` (${clo.level})` : ""}: ${clo.statement}${clo.plos.length ? ` → maps to ${clo.plos.join(", ")}` : " → not mapped"}`);
    }
  } else {
    lines.push("Course learning outcomes: none recorded yet.");
  }
  if (c.plos.length > 0) {
    lines.push("Programme learning outcomes:");
    for (const plo of c.plos) lines.push(`- ${plo.code}: ${plo.statement}`);
  }
  lines.push(c.attainmentSummary ? `Latest attainment results:\n${c.attainmentSummary}` : "Attainment results: none imported.");
  return lines.join("\n");
}
