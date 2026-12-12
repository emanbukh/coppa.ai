import { describe, it, expect } from "vitest";
import { TIER_LIMITS } from "@/lib/tenant/types";

describe("TIER_LIMITS", () => {
  it("free tier has 2 free credits and no monthly credits", () => {
    expect(TIER_LIMITS.free.freeCredits).toBe(2);
    expect(TIER_LIMITS.free.monthlyCredits).toBe(0);
  });

  it("basic tier has 2 monthly credits and platform tokens", () => {
    expect(TIER_LIMITS.basic.monthlyCredits).toBe(2);
    expect(TIER_LIMITS.basic.platformTokens).toBe(500_000);
    expect(TIER_LIMITS.basic.canChat).toBe(true);
  });

  it("pro tier has 10 monthly credits and 2M platform tokens", () => {
    expect(TIER_LIMITS.pro.monthlyCredits).toBe(10);
    expect(TIER_LIMITS.pro.platformTokens).toBe(2_000_000);
  });

  it("free tier cannot download DOCX, edit, use Drive, or chat", () => {
    expect(TIER_LIMITS.free.canDownloadDocx).toBe(false);
    expect(TIER_LIMITS.free.canEdit).toBe(false);
    expect(TIER_LIMITS.free.canDrive).toBe(false);
    expect(TIER_LIMITS.free.canChat).toBe(false);
  });

  it("basic and pro can download DOCX, edit, use Drive, and chat", () => {
    for (const tier of ["basic", "pro"] as const) {
      expect(TIER_LIMITS[tier].canDownloadDocx).toBe(true);
      expect(TIER_LIMITS[tier].canEdit).toBe(true);
      expect(TIER_LIMITS[tier].canDrive).toBe(true);
      expect(TIER_LIMITS[tier].canChat).toBe(true);
    }
  });
});
