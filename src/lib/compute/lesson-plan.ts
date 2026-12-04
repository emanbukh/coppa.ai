export function computeLessonPlanData(extracted: Record<string, unknown>): Record<string, string> {
  const weeks = (extracted.weeks as Array<{ topic: string; clo: string }>) ?? [];
  const result: Record<string, string> = {};
  for (let w = 0; w < weeks.length; w++) {
    result[`week${w + 1}_clo`] = weeks[w]?.clo ?? "";
  }
  return result;
}
