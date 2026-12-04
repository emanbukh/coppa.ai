export function computeCqiData(extracted: Record<string, unknown>): Record<string, string> {
  const students = (extracted.students as Array<{ name: string; a1: number; a2: number; a2p: number; a3: number; total: number }>) ?? [];
  if (students.length === 0) return {};
  const totals = students.map((s) => s.total);
  const mean = totals.reduce((a, b) => a + b, 0) / totals.length;
  const passing = totals.filter((t) => t >= 50).length;
  const cloAttainments = (extracted.clo_attainments as Array<{ id: string; attainment: number }>) ?? [];
  const attained = cloAttainments.filter((c) => c.attainment >= 65).length;
  return {
    classMean: `${mean.toFixed(1)}%`,
    passRate: `${Math.round((passing / students.length) * 100)}%`,
    studentCount: String(students.length),
    closAttained: String(attained),
  };
}
