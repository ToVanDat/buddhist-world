import { describe, it, expect } from "vitest";
import { playerStatePayload, REGIONS } from "@bw/shared";
import { isPositionInBounds, normalizeYaw, resolveSavedLocation, validateMove } from "./movement.js";
import type { RegionNavmesh } from "../modules/world/navmeshPathfinding.js";

const region = REGIONS.temple_complex!;
describe("validateMove", () => {
  it("chấp nhận bước đi bình thường", () => {
    expect(validateMove(region, [0, 1, 0], [0.5, 1, 0], 0.1).ok).toBe(true);
  });
  it("từ chối teleport", () => {
    const v = validateMove(region, [0, 1, 0], [50, 1, 0], 0.1);
    expect(v.ok).toBe(false);
    if (!v.ok) { expect(v.reason).toBe("too_fast"); expect(v.position).toEqual([0, 1, 0]); }
  });
  it("rejects a non-finite or out-of-bounds previous server position", () => {
    expect(validateMove(region, [Number.NaN, 1, 0], [0.5, 1, 0], 0.1)).toMatchObject({
      ok: false, reason: "out_of_bounds",
    });
    expect(validateMove(region, [999, 1, 0], [0.5, 1, 0], 0.1)).toMatchObject({
      ok: false, reason: "out_of_bounds",
    });
  });
  it("rejects non-finite and non-positive server time deltas", () => {
    for (const dt of [Number.NaN, Number.POSITIVE_INFINITY, 0, -0.1]) {
      expect(validateMove(region, [0, 1, 0], [0.1, 1, 0], dt)).toMatchObject({
        ok: false, reason: "too_fast",
      });
    }
  });
  it("từ chối ra ngoài ranh giới region", () => {
    const v = validateMove(region, [119, 1, 0], [121, 1, 0], 1);
    expect(v.ok).toBe(false);
    if (!v.ok) expect(v.reason).toBe("out_of_bounds");
  });
  it("không cho gian lận bằng dt rất lớn", () => {
    expect(validateMove(region, [0, 1, 0], [50, 1, 0], 9999).ok).toBe(false);
  });
  it("rejects persisted positions containing NaN or infinity", () => {
    expect(isPositionInBounds(region, [Number.NaN, 1, 0])).toBe(false);
    expect(isPositionInBounds(region, [0, Number.POSITIVE_INFINITY, 0])).toBe(false);
  });
  it("accepts a finite saved position inside the region bounds", () => {
    expect(isPositionInBounds(region, [0, 1, 0])).toBe(true);
  });
});

describe("normalizeYaw", () => {
  it("keeps ordinary angles unchanged", () => expect(normalizeYaw(0.75)).toBeCloseTo(0.75));
  it("wraps angles into the -PI to PI interval", () => {
    expect(normalizeYaw(Math.PI * 3)).toBeCloseTo(-Math.PI);
    expect(normalizeYaw(-Math.PI * 3)).toBeCloseTo(-Math.PI);
  });
  it("uses a safe fallback for non-finite values", () => {
    expect(normalizeYaw(Number.NaN, 1.25)).toBeCloseTo(1.25);
  });
});

describe("resolveSavedLocation", () => {
  it("restores a saved checkpoint position and its facing direction", () => {
    const spawn = region.spawns[0]!;
    expect(resolveSavedLocation(region, {
      regionId: region.id, spawnId: spawn.id, position: [2, 1, 39], yaw: 0.75,
    })).toEqual({ position: [2, 1, 39], yaw: 0.75 });
  });
  it("normalizes an out-of-range persisted yaw", () => {
    const spawn = region.spawns[0]!;
    const restored = resolveSavedLocation(region, {
      regionId: region.id, spawnId: spawn.id, position: [2, 1, 19], yaw: Math.PI * 3,
    });
    expect(restored?.yaw).toBeCloseTo(-Math.PI);
  });
  it("rejects a saved checkpoint from another region", () => {
    expect(resolveSavedLocation(region, {
      regionId: "unknown", spawnId: region.defaultSpawn, position: [0, 1, 0],
    })).toBeNull();
  });
  it("rejects an unknown checkpoint id", () => {
    expect(resolveSavedLocation(region, {
      regionId: region.id, spawnId: "not-a-checkpoint", position: [0, 1, 0],
    })).toBeNull();
  });
  it("rejects non-finite or out-of-bounds persisted coordinates", () => {
    expect(resolveSavedLocation(region, {
      regionId: region.id, spawnId: region.defaultSpawn, position: [Number.NaN, 1, 0],
    })).toBeNull();
    expect(resolveSavedLocation(region, {
      regionId: region.id, spawnId: region.defaultSpawn, position: [999, 1, 0],
    })).toBeNull();
  });
  it("rejects an in-bounds saved position that is not on the authoritative navmesh", () => {
    const mesh: RegionNavmesh = {
      version: 1, regionId: region.id, coordinateSystem: "Y_UP_METERS",
      vertices: [[0,0,0],[2,0,0],[0,0,2]],
      polygons: [{ id: 0, vertices: [0,1,2], neighbors: [] }],
    };
    expect(resolveSavedLocation(region, {
      regionId: region.id, spawnId: region.defaultSpawn, position: [10, 0, 10],
    }, mesh)).toBeNull();
  });
  it("rejects a saved location when the supplied navmesh belongs to another region", () => {
    const foreign: RegionNavmesh = {
      version: 1, regionId: "another-region", coordinateSystem: "Y_UP_METERS", maxSlopeDegrees: 55,
      vertices: [[-1,0,-1],[1,0,-1],[0,0,1]],
      polygons: [{ id: 0, vertices: [0,1,2], neighbors: [] }],
    };
    expect(resolveSavedLocation(region, {
      regionId: region.id, spawnId: region.defaultSpawn, position: [0, 0, 0],
    }, foreign)).toBeNull();
  });

  it("preserves legacy saved-location restoration when navmesh is unavailable", () => {
    expect(resolveSavedLocation(region, {
      regionId: region.id, spawnId: region.defaultSpawn, position: [2, 1, 19],
    }, null)).not.toBeNull();
  });
});


describe("validateMove with authoritative navigation data", () => {
  const separated: RegionNavmesh = {
    version: 1, regionId: "test", coordinateSystem: "Y_UP_METERS",
    vertices: [[-1,0,-1],[1,0,-1],[0,0,1],[4,0,-1],[6,0,-1],[5,0,1]],
    polygons: [
      // Upward-facing winding is required by the Y_UP_METERS navmesh contract.
      { id: 0, vertices: [0,2,1], neighbors: [] },
      { id: 1, vertices: [3,5,4], neighbors: [] },
    ],
  };
  it("rejects a segment crossing non-walkable space and preserves the last valid position", () => {
    const last: [number,number,number] = [-0.1,0,0];
    const next: [number,number,number] = [5,0,0];
    const verdict = validateMove(region, last, next, 1, separated);
    expect(verdict).toMatchObject({ ok: false, reason: "not_walkable", position: last });
  });
  it("rejects a navmesh owned by a different region", () => {
    const foreign: RegionNavmesh = {
      version: 1, regionId: "another-region", coordinateSystem: "Y_UP_METERS", maxSlopeDegrees: 55,
      vertices: [[-1,0,-1],[1,0,-1],[0,0,1]],
      polygons: [{ id: 0, vertices: [0,1,2], neighbors: [] }],
    };
    expect(validateMove(region, [0,0,0], [0.1,0,0], 0.1, foreign)).toMatchObject({
      ok: false, reason: "not_walkable", position: [0,0,0],
    });
  });

  it("uses the documented bounds-and-speed fallback when navmesh is unavailable", () => {
    expect(validateMove(region, [0,1,0], [0.5,1,0], 0.1, null).ok).toBe(true);
  });

  it("keeps valid airborne movement over the navmesh instead of correcting a jump to the floor", () => {
    const flatMesh: RegionNavmesh = {
      version: 1, regionId: region.id, coordinateSystem: "Y_UP_METERS", maxSlopeDegrees: 55,
      vertices: [[-2,0,-2],[2,0,-2],[0,0,2]],
      // Keep the test surface upward-facing so it exercises airborne clearance,
      // not the invalid-winding rejection path.
      polygons: [{ id: 0, vertices: [0,2,1], neighbors: [] }],
    };
    expect(validateMove(region, [0,0.8,0], [0.1,1.7,0], 0.2, flatMesh, "jump").ok).toBe(true);
    expect(validateMove(region, [0,0.8,0], [0.1,1.7,0], 0.2, flatMesh, "walk")).toMatchObject({
      ok: false, reason: "not_walkable", position: [0,0.8,0],
    });
  });
});

describe("playerStatePayload sequence validation", () => {
  const base = { p: [0, 1, 0], yaw: 0, anim: "idle" as const };
  it("accepts safe non-negative integer sequence numbers", () => {
    expect(playerStatePayload.safeParse({ ...base, seq: Number.MAX_SAFE_INTEGER }).success).toBe(true);
  });
  it("rejects fractional, negative, and unsafe sequence numbers", () => {
    for (const seq of [1.5, -1, Number.MAX_SAFE_INTEGER + 1, Number.POSITIVE_INFINITY]) {
      expect(playerStatePayload.safeParse({ ...base, seq }).success).toBe(false);
    }
  });
});
