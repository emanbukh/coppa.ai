import { describe, expect, it } from "vitest";
import { ConfigurationError, parsePublicEnv, parseServerEnv } from "@/lib/env";

const base = {
  NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:55321",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_example_key_123456",
};

describe("env", () => {
  it("parses valid public env and applies defaults", () => {
    const env = parsePublicEnv(base);
    expect(env.NEXT_PUBLIC_APP_URL).toBe("http://localhost:3000");
  });

  it("rejects a missing Supabase URL with a ConfigurationError", () => {
    expect(() => parsePublicEnv({ ...base, NEXT_PUBLIC_SUPABASE_URL: undefined })).toThrow(ConfigurationError);
  });

  it("defaults the model and effort, and keeps the API key optional", () => {
    const env = parseServerEnv(base);
    expect(env.COURSEFILE_AI_MODEL).toBe("claude-opus-5-5");
    expect(env.COURSEFILE_AI_EFFORT).toBe("medium");
    expect(env.ANTHROPIC_API_KEY).toBeUndefined();
  });

  it("rejects an invalid effort level", () => {
    expect(() => parseServerEnv({ ...base, COURSEFILE_AI_EFFORT: "extreme" })).toThrow(/COURSEFILE_AI_EFFORT/);
  });
});
