export function computeTable4Data(extracted: Record<string, unknown>): Record<string, string> {
  const creditValue = Number(extracted.creditValue ?? 3);
  const totalSLT = creditValue * 40;
  const lectureHours = creditValue * 14;
  const tutorialHours = Math.round(creditValue * 14 * 0.5);
  const practicalHours = Number(extracted.practicalHours ?? 0);
  const selfStudyHours = totalSLT - lectureHours - tutorialHours - practicalHours;
  return {
    lecture_hours: String(lectureHours),
    tutorial_hours: String(tutorialHours),
    practical_hours: String(practicalHours),
    self_study_hours: String(selfStudyHours),
    sltDistribution: `Lecture: ${lectureHours}h, Tutorial: ${tutorialHours}h, Self-study: ${selfStudyHours}h. Total: ${totalSLT}h (${creditValue} credits × 40 SLT).`,
  };
}
