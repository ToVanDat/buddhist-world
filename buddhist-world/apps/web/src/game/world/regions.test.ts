import { describe, expect, it } from "vitest";
import { REGIONS, validateRegionManifest } from "@bw/shared";

describe("validateRegionManifest", () => {
  it("accepts the current authored region manifest", () => {
    expect(validateRegionManifest(REGIONS)).toEqual([]);
  });

  it("reports invalid spawn, default spawn, asset path and LOD metadata", () => {
    const regions = structuredClone(REGIONS);
    const region = regions.temple_complex!;
    region.spawns[0]!.position = [Number.NaN, 1, 2];
    region.defaultSpawn = "missing_spawn";
    region.assets = [{
      id: "broken_asset",
      src: "assets/not-a-glb.gltf",
      lods: [
        { src: "/assets/lod-near.glb", distance: 0 },
        { src: "/assets/lod-mid.glb", distance: 20 },
        { src: "/assets/lod-far.glb", distance: 10 },
      ],
    }];

    const issues = validateRegionManifest(regions);
    expect(issues.some((issue) => issue.path === "spawns[0].position")).toBe(true);
    expect(issues.some((issue) => issue.path === "defaultSpawn")).toBe(true);
    expect(issues.some((issue) => issue.path === "assets[0].src")).toBe(true);
    expect(issues.some((issue) => issue.path === "assets[0].lods[0].distance")).toBe(true);
    expect(issues.some((issue) => issue.path === "assets[0].lods[2].distance")).toBe(true);
  });

  it("reports duplicate spawn and asset identifiers", () => {
    const regions = structuredClone(REGIONS);
    const region = regions.temple_complex!;
    region.spawns.push({ ...region.spawns[0]!, position: [1, 1, 1] });
    region.assets = [
      { id: "tree", src: "/assets/tree-a.glb" },
      { id: "tree", src: "/assets/tree-b.glb" },
    ];

    const issues = validateRegionManifest(regions);
    expect(issues.some((issue) => issue.message.includes("duplicate spawn id"))).toBe(true);
    expect(issues.some((issue) => issue.message.includes("duplicate asset id"))).toBe(true);
  });
});

describe("region chunk manifest", () => {
  it("accepts chunk bounds, streaming radii and asset ownership", () => {
    const regions = structuredClone(REGIONS);
    const region = regions.temple_complex!;
    region.chunks = [{ id: "courtyard", bounds: { min: [-20, -2, -20], max: [20, 15, 20] }, loadRadius: 35, unloadRadius: 48, priority: 10 }];
    region.assets = [{ id: "courtyard-gate", src: "/assets/courtyard-gate.glb", chunkId: "courtyard", collision: false }];
    expect(validateRegionManifest(regions)).toEqual([]);
  });
  it("rejects out-of-region bounds, invalid hysteresis and unknown chunk references", () => {
    const regions = structuredClone(REGIONS);
    const region = regions.temple_complex!;
    region.chunks = [{ id: "courtyard", bounds: { min: [-200, -2, -20], max: [20, 15, 20] }, loadRadius: 50, unloadRadius: 40 }];
    region.assets = [{ id: "orphan", src: "/assets/orphan.glb", chunkId: "missing" }];
    const issues = validateRegionManifest(regions);
    expect(issues.some((issue) => issue.path === "chunks[0].bounds[0]")).toBe(true);
    expect(issues.some((issue) => issue.path === "chunks[0].unloadRadius")).toBe(true);
    expect(issues.some((issue) => issue.path === "assets[0].chunkId")).toBe(true);
  });
  it("rejects duplicate chunk ids and non-finite priorities", () => {
    const regions = structuredClone(REGIONS);
    const region = regions.temple_complex!;
    const chunk = { id: "courtyard", bounds: { min: [-20, -2, -20] as [number, number, number], max: [20, 15, 20] as [number, number, number] }, loadRadius: 30, unloadRadius: 45, priority: Number.NaN };
    region.chunks = [chunk, { ...chunk }];
    const issues = validateRegionManifest(regions);
    expect(issues.some((issue) => issue.message.includes("duplicate chunk id"))).toBe(true);
    expect(issues.some((issue) => issue.path === "chunks[0].priority")).toBe(true);
  });
});

describe("known asset payload compatibility", () => {
  it("does not mount the mislabeled Bruce dance preview as the Fizz sea animal", () => {
    const fizz = REGIONS.temple_complex?.assets.find((asset) => asset.id === "fizz_sea_animal");
    expect(fizz?.enabled).toBe(false);
  });

  it("normalizes the imported bamboo geometry and streams it in its own west-grove chunk", () => {
    const region = REGIONS.temple_complex!;
    const bamboo = region.assets.find((asset) => asset.id === "bamboo_grove");
    expect(bamboo?.scale).toEqual([0.01, 0.01, 0.01]);
    expect(bamboo?.chunkId).toBe("west_bamboo_grove");
    const chunk = region.chunks?.find((entry) => entry.id === "west_bamboo_grove");
    expect(chunk).toBeDefined();
    expect(bamboo?.position?.[0]).toBeGreaterThanOrEqual(chunk!.bounds.min[0]);
    expect(bamboo?.position?.[0]).toBeLessThanOrEqual(chunk!.bounds.max[0]);
    expect(bamboo?.position?.[2]).toBeGreaterThanOrEqual(chunk!.bounds.min[2]);
    expect(bamboo?.position?.[2]).toBeLessThanOrEqual(chunk!.bounds.max[2]);
  });
});
