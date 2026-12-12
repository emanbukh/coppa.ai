import { z } from "zod";
import { isChatModelId, isProviderId, PROVIDER_IDS, PROVIDERS, type ProviderId } from "./providers";

/**
 * Model catalogue built from each connected provider's live model listing, so every model a key can use is offered.
 * A model is referenced everywhere by its key "<provider>:<model id>".
 */
export const EFFORT_LEVELS = ["low", "medium", "high", "xhigh", "max"] as const;
export type EffortLevel = (typeof EFFORT_LEVELS)[number];

export interface ModelOption {
  provider: ProviderId;
  id: string;
  key: string;
  displayName: string;
  lifecycle: "active" | "deprecated";
  createdAt: string | null;
  maxTokens: number | null;
  effortLevels: EffortLevel[];
  structuredOutputs: boolean;
  /** Tool (function) calling; false only when the provider says so. */
  toolUse?: boolean;
}

const MODEL_ID = /^[A-Za-z0-9][A-Za-z0-9._:/@+-]{0,150}$/;
/** Upper bound on a provider's stored model list (AI-L5). */
export const MAX_MODELS_PER_PROVIDER = 1000;
export const MODEL_KEY = /^[a-z]+:[A-Za-z0-9][A-Za-z0-9._:/@+-]{0,150}$/;

export function modelKey(provider: ProviderId, id: string): string {
  return `${provider}:${id}`;
}

/** Parse "<provider>:<id>"; legacy bare ids are treated as Anthropic models. */
export function parseModelKey(value: string | null | undefined): { provider: ProviderId; id: string } | null {
  if (!value) return null;
  const i = value.indexOf(":");
  const maybe = i > 0 ? value.slice(0, i) : "";
  if (isProviderId(maybe)) {
    const id = value.slice(i + 1);
    return MODEL_ID.test(id) ? { provider: maybe, id } : null;
  }
  return MODEL_ID.test(value) ? { provider: "anthropic", id: value } : null;
}

/** Minimal shape of an Anthropic Models API entry. */
export interface AnthropicModelInfo {
  id: string;
  display_name?: string | null;
  created_at?: string | null;
  lifecycle?: string | null;
  max_tokens?: number | null;
  capabilities?: {
    effort?: ({ supported?: boolean } & Partial<Record<EffortLevel, { supported?: boolean }>>) | null;
    structured_outputs?: { supported?: boolean } | null;
  } | null;
}
/** @deprecated alias kept for readability in older code */
export type ModelInfoLike = AnthropicModelInfo;

export function fromAnthropic(info: AnthropicModelInfo): ModelOption | null {
  if (!MODEL_ID.test(info.id) || info.lifecycle === "retired") return null;
  const effort = info.capabilities?.effort;
  return {
    provider: "anthropic",
    id: info.id,
    key: modelKey("anthropic", info.id),
    displayName: info.display_name?.trim() || info.id,
    lifecycle: info.lifecycle === "deprecated" ? "deprecated" : "active",
    createdAt: info.created_at ?? null,
    maxTokens: typeof info.max_tokens === "number" && info.max_tokens > 0 ? info.max_tokens : null,
    effortLevels: effort?.supported ? EFFORT_LEVELS.filter((l) => effort[l]?.supported) : [],
    structuredOutputs: info.capabilities?.structured_outputs?.supported === true,
    toolUse: true,
  };
}
/** Back-compat name used by existing tests/callers. */
export const toModelOption = fromAnthropic;

/** Minimal shape of an OpenAI-compatible /models entry (OpenAI, Gemini, OpenRouter, Mistral, Groq, DeepSeek, xAI). */
export interface CompatModelInfo {
  id: string;
  created?: number | null;
  name?: string | null;
  display_name?: string | null;
  owned_by?: string | null;
  context_length?: number | null;
  architecture?: { output_modalities?: string[] | null } | null;
  capabilities?: { completion_chat?: boolean | null; function_calling?: boolean | null } | null;
  deprecation?: string | null;
  /** OpenRouter: request parameters the model accepts (e.g. "tools"). */
  supported_parameters?: string[] | null;
}

export function fromCompatible(provider: ProviderId, info: CompatModelInfo): ModelOption | null {
  const id = provider === "google" ? info.id.replace(/^models\//, "") : info.id;
  if (!MODEL_ID.test(id) || !isChatModelId(id)) return null;
  if (info.architecture?.output_modalities && !info.architecture.output_modalities.includes("text")) return null;
  if (info.capabilities && info.capabilities.completion_chat === false) return null;
  return {
    provider,
    id,
    key: modelKey(provider, id),
    displayName: (info.name ?? info.display_name ?? id).trim() || id,
    lifecycle: info.deprecation ? "deprecated" : "active",
    createdAt: typeof info.created === "number" && info.created > 0 ? new Date(info.created * 1000).toISOString() : null,
    maxTokens: null,
    effortLevels: [],
    // JSON mode is requested and the reply is validated; an invalid reply returns a clear error.
    structuredOutputs: true,
    toolUse: Array.isArray(info.supported_parameters)
      ? info.supported_parameters.includes("tools")
      : info.capabilities?.function_calling === false
        ? false
        : true,
  };
}

// ---------------------------------------------------------------------------
// User-facing model filtering & provider label resolution (J7)
// ---------------------------------------------------------------------------

/** Internal/test model patterns that should not appear in user-facing lists. */
const INTERNAL_MODEL_PATTERNS = [
  /\bjev-/i,       // internal test models
  /\bseed-/i,      // internal test models
  /:night\b/i,     // internal routing variant
  /:netra\b/i,     // internal routing variant
  /:tencent\b/i,   // internal routing variant
];

/** Returns true if a model id looks like an internal/test model that users should not see. */
export function isInternalModel(id: string): boolean {
  return INTERNAL_MODEL_PATTERNS.some((p) => p.test(id));
}

/** Filter a model list to only user-facing models (excludes internal/test variants). */
export function filterUserFacingModels(models: ModelOption[]): ModelOption[] {
  return models.filter((m) => !isInternalModel(m.id));
}

/**
 * Resolve a human-readable provider label from the model id.
 * Router providers (OpenRouter, Ariaseta) proxy models from many vendors;
 * this inspects the model id to return the actual vendor name.
 */
export function resolveProviderLabel(model: ModelOption): string {
  const def = PROVIDERS[model.provider];
  // Only override for router/aggregator providers
  if (model.provider !== "openrouter" && model.provider !== "ariaseta") {
    return def.label;
  }
  const id = model.id.toLowerCase();
  if (id.startsWith("gpt-") || id.startsWith("openai/") || id.startsWith("o1") || id.startsWith("o3") || id.startsWith("o4")) return "OpenAI";
  if (id.startsWith("claude-") || id.startsWith("anthropic/")) return "Anthropic";
  if (id.startsWith("deepseek")) return "DeepSeek";
  if (id.startsWith("gemini") || id.startsWith("google/")) return "Google";
  if (id.startsWith("meta-llama/") || id.startsWith("llama")) return "Meta";
  if (id.startsWith("mistral") || id.startsWith("mistralai/")) return "Mistral";
  if (id.startsWith("qwen")) return "Qwen";
  if (id.startsWith("command")) return "Cohere";
  // Fall back to the router's own label (without the parenthetical)
  if (model.provider === "ariaseta") return "Ariaseta";
  return "OpenRouter";
}

/** Newest first within each provider (deprecated last); providers in registry order. */
export function sortModels(models: ModelOption[]): ModelOption[] {
  const order = Object.keys(PROVIDERS);
  return [...models].sort((a, b) => {
    if (a.provider !== b.provider) return order.indexOf(a.provider) - order.indexOf(b.provider);
    if (a.lifecycle !== b.lifecycle) return a.lifecycle === "active" ? -1 : 1;
    // Prefer base models over routing variants (e.g. deepseek-v4.1-flash-1017 over :tencent)
    const aVariant = a.id.includes(":") ? 1 : 0;
    const bVariant = b.id.includes(":") ? 1 : 0;
    if (aVariant !== bVariant) return aVariant - bVariant;
    // Newest first by createdAt; when equal or missing, reverse-alpha so higher versions
    // (e.g. deepseek-v4.1-flash) sort before lower ones (deepseek-v4-flash).
    return (b.createdAt ?? "").localeCompare(a.createdAt ?? "") || b.id.localeCompare(a.id);
  });
}

/** Models for which the Anthropic API supports server-side refusal fallbacks ("default" routing). */
const SERVER_FALLBACK_MODELS = new Set(["claude-fable-5-2", "claude-fable-5-1", "claude-opus-5-5", "claude-opus-5", "claude-sonnet-5-5"]);

export interface RequestParams {
  model: string;
  maxTokens: number;
  effort: EffortLevel | null;
  serverFallbacks: boolean;
}

/** Anthropic request parameters from the model's declared capabilities. */
export function requestParamsFor(modelId: string, option: ModelOption | null, effort: EffortLevel | null, wanted = 64_000): RequestParams {
  return {
    model: modelId,
    maxTokens: Math.max(1024, Math.min(wanted, option?.maxTokens ?? wanted)),
    effort: effort && option?.effortLevels.includes(effort) ? effort : null,
    serverFallbacks: SERVER_FALLBACK_MODELS.has(modelId),
  };
}

/** Pick the model key: requested if offered, else the default if offered, else the first (sorted) model.
 * Internal/test variants (`:tencent`, `:night`, `:netra`, etc.) are never selected even when present in
 * the provided list — this is a defence-in-depth guard for callers that pass an unfiltered model list. */
export function chooseModel(models: ModelOption[], requested: string | null | undefined, fallbackDefault: string | null): string | null {
  const userFacing = models.filter((m) => !isInternalModel(m.id));
  const keys = new Set(userFacing.map((m) => m.key));
  const norm = (v: string | null | undefined) => {
    const p = parseModelKey(v);
    return p ? modelKey(p.provider, p.id) : null;
  };
  const r = norm(requested);
  if (r && keys.has(r)) return r;
  const d = norm(fallbackDefault);
  if (d && keys.has(d)) return d;
  return sortModels(userFacing)[0]?.key ?? null;
}

export function lastFour(key: string): string {
  return key.trim().slice(-4);
}

/** Provider-specific sanity check before contacting the API. */
export function looksLikeApiKey(key: string, provider: ProviderId = "anthropic"): boolean {
  return PROVIDERS[provider].keyPattern.test(key.trim());
}

const storedModelSchema = z.object({
  provider: z.enum(PROVIDER_IDS),
  id: z.string().regex(MODEL_ID),
  key: z.string(),
  displayName: z.string().max(200),
  lifecycle: z.enum(["active", "deprecated"]),
  createdAt: z.string().max(40).nullable(),
  maxTokens: z.number().int().positive().nullable(),
  effortLevels: z.array(z.enum(EFFORT_LEVELS)),
  structuredOutputs: z.boolean(),
  toolUse: z.boolean().optional(),
});

/**
 * Validate a stored model list for ONE provider (AI-M3): entries must belong to that provider with a consistent key,
 * so a hand-edited row can never route a model through another provider's (or the operator's) key.
 */
export function parseStoredModels(provider: ProviderId, value: unknown): ModelOption[] {
  if (!Array.isArray(value)) return [];
  const out: ModelOption[] = [];
  for (const entry of value.slice(0, MAX_MODELS_PER_PROVIDER)) {
    const parsed = storedModelSchema.safeParse(entry);
    if (!parsed.success) continue;
    const m = parsed.data;
    if (m.provider !== provider || m.key !== modelKey(provider, m.id)) continue;
    if (PROVIDERS[provider].kind !== "anthropic" && !isChatModelId(m.id)) continue;
    out.push(m);
  }
  return out;
}
