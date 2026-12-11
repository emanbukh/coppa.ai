import type { ModelChoice } from "@/components/ai/model-options";
import { filterUserFacingModels, resolveProviderLabel, type ModelOption } from "./models";

/** Serializable picker entries (no secrets) for client components. */
export function toModelChoices(models: ModelOption[]): ModelChoice[] {
  return filterUserFacingModels(models).map((m) => ({
    id: m.key,
    label: `${m.displayName}${m.displayName === m.id ? "" : ` (${m.id})`}${m.lifecycle === "deprecated" ? " — deprecated" : ""}`,
    group: resolveProviderLabel(m),
  }));
}
