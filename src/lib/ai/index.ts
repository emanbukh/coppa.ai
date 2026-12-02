import "server-only";
import { serverEnv } from "@/lib/env";
import { AnthropicProvider } from "./anthropic";
import { OpenRouterProvider } from "./openrouter";
import { ProviderUnavailableError, type LlmProvider } from "./types";

/** Resolve the configured LLM provider. Throws ProviderUnavailableError when not configured. */
export function getLlmProvider(): LlmProvider {
  const env = serverEnv();
  if (!env.ANTHROPIC_API_KEY) {
    throw new ProviderUnavailableError(
      "AI provider is not configured. Set ANTHROPIC_API_KEY in the server environment.",
    );
  }
  // OpenRouter keys start with "sk-or-" — route to the OpenRouter provider.
  if (env.ANTHROPIC_API_KEY.startsWith("sk-or-")) {
    return new OpenRouterProvider({ apiKey: env.ANTHROPIC_API_KEY, model: env.COURSEFILE_AI_MODEL });
  }
  return new AnthropicProvider({ apiKey: env.ANTHROPIC_API_KEY, model: env.COURSEFILE_AI_MODEL, effort: env.COURSEFILE_AI_EFFORT });
}

export * from "./types";
