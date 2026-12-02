import { describe, expect, it } from "vitest";
import { en, isLocale, ms, translator } from "@/lib/i18n/dictionaries";

describe("i18n dictionaries", () => {
  it("Malay covers every English key with a non-empty, distinct-from-key string", () => {
    expect(Object.keys(ms).sort()).toEqual(Object.keys(en).sort());
    for (const [k, v] of Object.entries(ms)) {
      expect(v.trim().length, k).toBeGreaterThan(0);
      expect(v, k).not.toBe(k);
    }
  });

  it("keeps product names and agent codenames untranslated", () => {
    expect(ms["landing.p1.body"]).toContain("JARVIS");
    expect(ms["landing.lead"]).toContain("coursefile.ai");
  });

  it("translator and locale guard", () => {
    expect(translator("ms")("nav.documents")).toBe("Dokumen");
    expect(translator("en")("nav.documents")).toBe("Documents");
    expect(isLocale("ms")).toBe(true);
    expect(isLocale("fr")).toBe(false);
  });
});
