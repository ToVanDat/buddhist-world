import { describe, expect, it } from "vitest";
import { CAMERA_MODE_PROFILES, resolveCameraDistance, resolveCameraObstructionDistance, resolveCameraFov, resolveCameraPitch } from "./cameraModes";

describe("cinematic camera modes", () => {
  it("keeps gameplay camera distance user-controlled", () => {
    expect(resolveCameraDistance("gameplay", 7)).toBe(7);
  });
  it("provides wider minimum framing for cinematic and photo modes", () => {
    expect(resolveCameraDistance("cinematic", 5)).toBe(9);
    expect(resolveCameraDistance("photo", 5)).toBe(12);
  });
  it("falls back to the mode minimum for invalid user distances", () => {
    expect(resolveCameraDistance("gameplay", Number.NaN)).toBe(7);
    expect(resolveCameraDistance("cinematic", Number.POSITIVE_INFINITY)).toBe(9);
    expect(resolveCameraDistance("photo", Number.NEGATIVE_INFINITY)).toBe(12);
    expect(resolveCameraDistance("gameplay", 99)).toBe(14);
    expect(resolveCameraDistance("cinematic", 2)).toBe(9);
  });
  it("keeps the camera on the player side of a Rapier obstruction", () => {
    expect(resolveCameraObstructionDistance(10, null)).toBe(10);
    expect(resolveCameraObstructionDistance(10, 4)).toBe(3.75);
    expect(resolveCameraObstructionDistance(10, 0.1)).toBe(0);
    expect(resolveCameraObstructionDistance(10, 0)).toBe(0);
    expect(resolveCameraObstructionDistance(10, 0.1, 0.02)).toBeCloseTo(0.08);
    expect(resolveCameraObstructionDistance(10, Number.NaN)).toBe(10);
    expect(resolveCameraObstructionDistance(Number.NaN, 4)).toBe(0);
  });
  it("smoothly damps camera FOV changes without overshooting", () => {
    expect(resolveCameraFov(55, 38, 10, 0.1)).toBeLessThan(55);
    expect(resolveCameraFov(55, 38, 10, 0.1)).toBeGreaterThan(38);
    expect(resolveCameraFov(55, 38, 0, 1)).toBe(55);
    expect(resolveCameraFov(Number.NaN, 38, 10, 0.1)).toBe(38);
  });
  it("sanitizes orbit pitch against non-finite and out-of-range input", () => {
    expect(resolveCameraPitch(Number.NaN)).toBe(0.35);
    expect(resolveCameraPitch(Number.POSITIVE_INFINITY, 0.6)).toBe(0.6);
    expect(resolveCameraPitch(-10)).toBe(-0.1);
    expect(resolveCameraPitch(10)).toBe(1.2);
  });
  it("keeps photo framing narrower than gameplay", () => {
    expect(CAMERA_MODE_PROFILES.photo.fov).toBeLessThan(CAMERA_MODE_PROFILES.gameplay.fov);
  });
});
