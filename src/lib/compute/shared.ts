export interface ComputeMetadata {
  fileName: string;
  date: Date;
}

export function computeSharedFields(
  extracted: Record<string, unknown>,
  metadata: ComputeMetadata,
): Record<string, string> {
  const assessments = (extracted.assessments as Array<{ code: string; weight: number }>) ?? [];
  const assessmentStructure = assessments.length > 0
    ? assessments.map((a) => `${a.code} ${a.weight}%`).join(" | ")
    : "";

  return {
    reportDate: metadata.date.toLocaleDateString("en-GB", {
      day: "numeric",
      month: "long",
      year: "numeric",
    }),
    sourceDocuments: metadata.fileName,
    reportingBasis: "Approved lesson plan and complete assessment documents",
    assessmentStructure,
    semester: String(extracted.semester ?? ""),
    lecturer: String(extracted.lecturer ?? ""),
  };
}
