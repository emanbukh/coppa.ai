import { computeSharedFields, type ComputeMetadata } from "./shared";
import { computeJsuData } from "./jsu";
import { computeCqiData } from "./cqi";
import { computeTable4Data } from "./table4";
import { computeLessonPlanData } from "./lesson-plan";
import { computeTeachingActivitiesData } from "./teaching-activities";

export type { ComputeMetadata } from "./shared";

export function computeDocumentData(
  docType: string,
  extracted: Record<string, unknown>,
  metadata: ComputeMetadata,
): Record<string, string> {
  const shared = computeSharedFields(extracted, metadata);
  const specific: Record<string, string> = (() => {
    switch (docType) {
      case "jsu": return computeJsuData(extracted);
      case "cqi": return computeCqiData(extracted);
      case "table4": return computeTable4Data(extracted);
      case "lesson_plan": return computeLessonPlanData(extracted);
      case "teaching_activities": return computeTeachingActivitiesData(extracted);
      default: return {};
    }
  })();
  return { ...shared, ...specific };
}
