import { describe, expect, it } from "vitest";
import { shouldShowProceduralFallback } from "./proceduralFallback";

describe("shouldShowProceduralFallback", () => {
  it("keeps the fallback visible while an authored asset is loading", () => {
    expect(shouldShowProceduralFallback(false)).toBe(true);
  });

  it("hides the fallback after the authored asset is ready", () => {
    expect(shouldShowProceduralFallback(true)).toBe(false);
  });
});
