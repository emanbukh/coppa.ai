export function computeTeachingActivitiesData(extracted: Record<string, unknown>): Record<string, string> {
  const creditValue = Number(extracted.creditValue ?? 3);
  const totalSLT = creditValue * 40;
  const faceToFace = creditValue * 14;
  const assessment = Math.round(totalSLT * 0.1);
  const independent = totalSLT - faceToFace - assessment;
  return {
    face_to_face_hours: String(faceToFace),
    independent_hours: String(independent),
    assessment_hours: String(assessment),
  };
}
