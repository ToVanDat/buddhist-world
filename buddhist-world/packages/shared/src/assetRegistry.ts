import { z } from "zod";
import { vec3 } from "./schemas.js";

/**
 * Asset registry is the identity/provenance layer. Region manifests should only
 * decide where an accepted asset is placed; they must not duplicate its build
 * metadata or acceptance state.
 */
export const assetVariantKind = z.enum(["visual", "collision", "navmesh", "impostor"]);
export const assetAcceptanceState = z.enum([
  "DRAFT",
  "PROCEDURAL_BASE",
  "TECHNICALLY_VALIDATED",
  "VISUALLY_ACCEPTED",
  "RUNTIME_ACCEPTED",
]);

export const assetVariantSchema = z.object({
  id: z.string().regex(/^(lod[0-3]|collision|navmesh|impostor|main)$/),
  kind: assetVariantKind,
  uri: z.string().min(1).max(512).startsWith("/").refine(
    (uri) => !uri.startsWith("//") && !uri.includes("\\") &&
      !uri.split("/").some((segment) => segment === "." || segment === "..") &&
      !uri.includes("%") && !/[?#\s]/.test(uri),
    "Asset URI must be a normalized same-origin path",
  ),
  sha256: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  byteSize: z.number().int().positive().optional(),
  triangleCount: z.number().int().nonnegative().optional(),
  textureBytes: z.number().int().nonnegative().optional(),
  maxTextureDimension: z.number().int().positive().optional(),
  distance: z.number().positive().optional(),
  hysteresis: z.number().min(0).max(1).optional(),
}).strict();

export const assetBudgetSchema = z.object({
  maxTriangles: z.number().int().positive(),
  maxTextureBytes: z.number().int().positive(),
  maxTextureDimension: z.number().int().positive(),
  maxDrawCalls: z.number().int().positive().optional(),
}).strict();

export const assetRecordSchema = z.object({
  id: z.string().regex(/^[a-z0-9][a-z0-9._-]{2,95}$/),
  version: z.number().int().positive(),
  category: z.enum(["architecture", "vegetation", "prop", "character", "water", "vfx", "terrain"]),
  tier: z.enum(["HERO", "ENVIRONMENT", "PROP", "VEGETATION", "CHARACTER", "EFFECT"]),
  status: assetAcceptanceState,
  sourceBlend: z.string().min(1).max(512).optional(),
  variants: z.array(assetVariantSchema).min(1),
  dependencies: z.array(z.string().regex(/^[a-z0-9][a-z0-9._-]{2,95}$/)).default([]),
  bounds: z.object({ min: vec3, max: vec3 }).strict().optional(),
  budget: assetBudgetSchema.optional(),
  tags: z.array(z.string().min(1).max(48)).max(32).default([]),
  updatedAt: z.string().datetime({ offset: true }),
}).strict().superRefine((asset, ctx) => {
  const variantIds = new Set<string>();
  let previousLodDistance = 0;
  for (const [index, variant] of asset.variants.entries()) {
    if (variantIds.has(variant.id)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["variants", index, "id"], message: "Duplicate variant id" });
    }
    variantIds.add(variant.id);
    if (variant.id.startsWith("lod")) {
      if (variant.kind !== "visual") {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["variants", index, "kind"], message: "LOD variants must be visual" });
      }
      if (variant.distance === undefined) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["variants", index, "distance"], message: "LOD variants require a positive camera distance" });
      } else if (variant.distance <= previousLodDistance) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["variants", index, "distance"], message: "LOD distances must be positive and strictly increasing in registry order" });
      }
      if (variant.distance !== undefined) previousLodDistance = variant.distance;
    }
    const expectedKind = variant.id === "collision" ? "collision"
      : variant.id === "navmesh" ? "navmesh"
      : variant.id === "impostor" ? "impostor"
      : variant.id === "main" || variant.id.startsWith("lod") ? "visual"
      : null;
    if (expectedKind && variant.kind !== expectedKind) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["variants", index, "kind"], message: `Variant "${variant.id}" must use kind "${expectedKind}"` });
    }
  }
  if (new Set(asset.dependencies).size !== asset.dependencies.length) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["dependencies"], message: "Dependencies must be unique" });
  }
  if (asset.budget) {
    for (const [index, variant] of asset.variants.entries()) {
      if (variant.triangleCount !== undefined && variant.triangleCount > asset.budget.maxTriangles) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["variants", index, "triangleCount"], message: "Variant exceeds the asset triangle budget" });
      }
      if (variant.textureBytes !== undefined && variant.textureBytes > asset.budget.maxTextureBytes) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["variants", index, "textureBytes"], message: "Variant exceeds the asset texture-byte budget" });
      }
      if (variant.maxTextureDimension !== undefined && variant.maxTextureDimension > asset.budget.maxTextureDimension) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["variants", index, "maxTextureDimension"], message: "Variant exceeds the asset texture-dimension budget" });
      }
    }
  }
  if (asset.bounds) {
    for (let axis = 0; axis < 3; axis += 1) {
      if (asset.bounds.min[axis]! >= asset.bounds.max[axis]!) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["bounds"], message: "Bounds min must be lower than max" });
        break;
      }
    }
  }
});

export const assetRegistrySchema = z.object({
  schemaVersion: z.literal(1),
  registryVersion: z.number().int().positive(),
  updatedAt: z.string().datetime({ offset: true }),
  assets: z.array(assetRecordSchema),
}).strict().superRefine((registry, ctx) => {
  const ids = new Set<string>();
  registry.assets.forEach((asset, index) => {
    if (ids.has(asset.id)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["assets", index, "id"], message: "Duplicate asset id" });
    }
    ids.add(asset.id);
  });
  registry.assets.forEach((asset, index) => {
    asset.dependencies.forEach((dependency) => {
      if (!ids.has(dependency)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["assets", index, "dependencies"], message: `Unknown dependency: ${dependency}` });
      }
    });
  });
});

export type AssetVariant = z.infer<typeof assetVariantSchema>;
export type AssetRecord = z.infer<typeof assetRecordSchema>;
export type AssetRegistryDocument = z.infer<typeof assetRegistrySchema>;

/** Technically validated phase-one assets; final visual and cultural acceptance remains a separate gate. */
export const ASSET_REGISTRY: AssetRegistryDocument = {
  schemaVersion: 1,
  registryVersion: 3,
  updatedAt: "2026-11-29T00:00:00+07:00",
  assets: [
    {
      id: "char_main_monk",
      version: 1,
      category: "character",
      tier: "CHARACTER",
      status: "TECHNICALLY_VALIDATED",
      dependencies: [],
      sourceBlend: "blender/projects/phase1_interaction_assets_v4_textured.blend",
      variants: [{
        id: "main",
        kind: "visual",
        uri: "/assets/characters/char_main_monk.glb",
        sha256: "124ab84311c9d7ac06c15fec87770a57a9d4f6ffc6a42be01b32472a07954581",
        byteSize: 1730520,
        triangleCount: 12648,
      }],
      budget: { maxTriangles: 15000, maxTextureBytes: 4194304, maxTextureDimension: 1024 },
      tags: ["phase1-review", "novice-monk", "animated"],
      updatedAt: "2026-11-29T00:00:00+07:00",
    },
    {
      id: "hero_tam_quan",
      version: 1,
      category: "architecture",
      tier: "HERO",
      status: "TECHNICALLY_VALIDATED",
      dependencies: [],
      sourceBlend: "blender/projects/phase1_hero_architecture_v5_textured.blend",
      variants: [{
        id: "main",
        kind: "visual",
        uri: "/assets/environments/hero_tam_quan.glb",
        sha256: "86426d83fcf4d55c904e703887109bf83bdf3886410c2d8fb704e21993913d37",
        byteSize: 5379864,
        triangleCount: 62768,
      }],
      budget: { maxTriangles: 70000, maxTextureBytes: 8388608, maxTextureDimension: 1024 },
      tags: ["phase1-review", "tam-quan", "temple-entrance"],
      updatedAt: "2026-11-29T00:00:00+07:00",
    },
    {
      id: "hero_main_hall",
      version: 1,
      category: "architecture",
      tier: "HERO",
      status: "TECHNICALLY_VALIDATED",
      dependencies: [],
      sourceBlend: "blender/projects/phase1_hero_architecture_v5_textured.blend",
      variants: [{
        id: "main",
        kind: "visual",
        uri: "/assets/environments/hero_main_hall.glb",
        sha256: "9660df2ce991338cda3cca413d7ccfae3f30166dbee2d1fc056bf6350ed08e99",
        byteSize: 6133628,
        triangleCount: 79620,
      }],
      budget: { maxTriangles: 85000, maxTextureBytes: 8388608, maxTextureDimension: 1024 },
      tags: ["phase1-review", "main-hall", "temple-center"],
      updatedAt: "2026-11-29T00:00:00+07:00",
    },
    {
      id: "district_bell_pavilion",
      version: 1,
      category: "architecture",
      tier: "ENVIRONMENT",
      status: "TECHNICALLY_VALIDATED",
      dependencies: [],
      sourceBlend: "blender/projects/phase1_hero_architecture_v5_textured.blend",
      variants: [{
        id: "main",
        kind: "visual",
        uri: "/assets/environments/district_bell_pavilion.glb",
        sha256: "2f2013243f993988c43cdea412eeea30c1e8633c592e2fe70df9eff00bcfe91a",
        byteSize: 4961436,
        triangleCount: 47476,
      }],
      budget: { maxTriangles: 55000, maxTextureBytes: 8388608, maxTextureDimension: 1024 },
      tags: ["phase1-review", "bell-pavilion", "district"],
      updatedAt: "2026-11-29T00:00:00+07:00",
    },
    {
      id: "district_drum_pavilion",
      version: 1,
      category: "architecture",
      tier: "ENVIRONMENT",
      status: "TECHNICALLY_VALIDATED",
      dependencies: [],
      sourceBlend: "blender/projects/phase1_hero_architecture_v5_textured.blend",
      variants: [{
        id: "main",
        kind: "visual",
        uri: "/assets/environments/district_drum_pavilion.glb",
        sha256: "932bb75302c11dfe79a169981a5aa68b79e5eb1849a071b5e8c3f784e0f3dae7",
        byteSize: 5172736,
        triangleCount: 49264,
      }],
      budget: { maxTriangles: 55000, maxTextureBytes: 8388608, maxTextureDimension: 1024 },
      tags: ["phase1-review", "drum-pavilion", "district"],
      updatedAt: "2026-11-29T00:00:00+07:00",
    },
    {
      id: "district_monk_quarters",
      version: 1,
      category: "architecture",
      tier: "ENVIRONMENT",
      status: "TECHNICALLY_VALIDATED",
      dependencies: [],
      sourceBlend: "blender/projects/phase1_hero_architecture_v5_textured.blend",
      variants: [{
        id: "main",
        kind: "visual",
        uri: "/assets/environments/district_monk_quarters.glb",
        sha256: "dc4f26fcf8394b89e16ce09824f549e0c49a03c97859d7aeec0149744dbaca84",
        byteSize: 4973340,
        triangleCount: 49396,
      }],
      budget: { maxTriangles: 55000, maxTextureBytes: 8388608, maxTextureDimension: 1024 },
      tags: ["phase1-review", "monk-quarters", "district"],
      updatedAt: "2026-11-29T00:00:00+07:00",
    },
    {
      id: "district_stone_pagoda",
      version: 1,
      category: "architecture",
      tier: "ENVIRONMENT",
      status: "TECHNICALLY_VALIDATED",
      dependencies: [],
      sourceBlend: "blender/projects/phase1_hero_architecture_v5_textured.blend",
      variants: [{
        id: "main",
        kind: "visual",
        uri: "/assets/environments/district_stone_pagoda.glb",
        sha256: "bd4e80b3e95705ae534a077da3b8ad3b1ad89b309fa3d57ec43f0437e128e56e",
        byteSize: 5381476,
        triangleCount: 46944,
      }],
      budget: { maxTriangles: 52000, maxTextureBytes: 8388608, maxTextureDimension: 1024 },
      tags: ["phase1-review", "stone-pagoda", "district"],
      updatedAt: "2026-11-29T00:00:00+07:00",
    },
    {
      id: "district_sutra_library",
      version: 1,
      category: "architecture",
      tier: "ENVIRONMENT",
      status: "TECHNICALLY_VALIDATED",
      dependencies: [],
      sourceBlend: "blender/projects/phase1_hero_architecture_v5_textured.blend",
      variants: [{
        id: "main",
        kind: "visual",
        uri: "/assets/environments/district_sutra_library.glb",
        sha256: "81ce0bbea8aa7334433ad0956666f673100e20779e3f307c1e7b1d02c1a8cf12",
        byteSize: 4964272,
        triangleCount: 52096,
      }],
      budget: { maxTriangles: 55000, maxTextureBytes: 8388608, maxTextureDimension: 1024 },
      tags: ["phase1-review", "sutra-library", "district"],
      updatedAt: "2026-11-29T00:00:00+07:00",
    },
    {
      id: "hero_bodhi_tree",
      version: 1,
      category: "vegetation",
      tier: "VEGETATION",
      status: "PROCEDURAL_BASE",
      dependencies: [],
      sourceBlend: "blender/projects/phase1_review_hero_vegetation.blend",
      variants: [{
        id: "main",
        kind: "visual",
        uri: "/assets/vegetation/hero_bodhi_tree.glb",
        sha256: "f1e38ec72204cfec4abe253a50fe69125d9d748998091431fadaadfb7b8118a6",
        byteSize: 1041800,
        triangleCount: 32232,
      }],
      budget: { maxTriangles: 45000, maxTextureBytes: 1048576, maxTextureDimension: 2048 },
      tags: ["phase1-review", "bodhi", "hero-tree", "procedural-base", "basecolor-texture"],
      updatedAt: "2026-11-29T00:00:00+07:00",
    },
    {
      id: "lotus_ecosystem",
      version: 1,
      category: "vegetation",
      tier: "VEGETATION",
      status: "PROCEDURAL_BASE",
      dependencies: [],
      sourceBlend: "blender/projects/phase1_review_hero_vegetation.blend",
      variants: [{
        id: "main",
        kind: "visual",
        uri: "/assets/vegetation/lotus_ecosystem.glb",
        sha256: "8916b866ed2494f684b3dc3120953e2122ec91f422e96509aff5301e592e8b87",
        byteSize: 1833876,
        triangleCount: 23360,
      }],
      budget: { maxTriangles: 45000, maxTextureBytes: 1048576, maxTextureDimension: 2048 },
      tags: ["phase1-review", "lotus", "pond", "procedural-base", "basecolor-texture"],
      updatedAt: "2026-11-29T00:00:00+07:00",
    },
    {
      id: "bamboo_grove",
      version: 1,
      category: "vegetation",
      tier: "VEGETATION",
      status: "DRAFT",
      dependencies: [],
      variants: [{ id: "main", kind: "visual", uri: "/assets/vegetation/bamboo.glb", byteSize: 13267424 }],
      tags: ["imported", "bamboo", "needs-visual-review"],
      updatedAt: "2026-11-30T14:00:00+07:00",
    },
    {
      id: "robinia_tree",
      version: 1,
      category: "vegetation",
      tier: "VEGETATION",
      status: "DRAFT",
      dependencies: [],
      variants: [{ id: "main", kind: "visual", uri: "/assets/vegetation/tree_robinia.glb", sha256: "c43b93aec11ae7b67d2218d4e45a89472548642efa1859c8052010ce371c0586", byteSize: 210585068 }],
      tags: ["imported", "robinia", "needs-visual-review"],
      updatedAt: "2026-11-30T14:00:00+07:00",
    },
    {
      id: "fizz_sea_animal",
      version: 1,
      category: "character",
      tier: "CHARACTER",
      status: "DRAFT",
      dependencies: [],
      variants: [{ id: "main", kind: "visual", uri: "/assets/animal/fizz_sea.glb", byteSize: 414820 }],
      tags: ["imported", "animal", "needs-rig-review"],
      updatedAt: "2026-11-30T14:00:00+07:00",
    },
    {
      id: "prop_temple_bell",
      version: 1,
      category: "prop",
      tier: "PROP",
      status: "PROCEDURAL_BASE",
      dependencies: [],
      sourceBlend: "blender/projects/phase1_interaction_assets_v4_textured.blend",
      variants: [{
        id: "main",
        kind: "visual",
        uri: "/assets/props/bell_main.glb",
        sha256: "a354b478613df63d4ade50e5a5301fe17eb0dd3f813b4c8f133bfa230145d941",
        byteSize: 117984,
        triangleCount: 3784,
      }],
      budget: { maxTriangles: 5000, maxTextureBytes: 1048576, maxTextureDimension: 1024 },
      tags: ["phase1-review", "interaction-prop", "bell"],
      updatedAt: "2026-11-29T00:00:00+07:00",
    },
    {
      id: "prop_buddha_statue",
      version: 1,
      category: "prop",
      tier: "PROP",
      status: "PROCEDURAL_BASE",
      dependencies: [],
      sourceBlend: "blender/projects/phase1_interaction_assets_v4_textured.blend",
      variants: [{
        id: "main",
        kind: "visual",
        uri: "/assets/props/buddha_statue.glb",
        sha256: "a61259696c7c19f087ce9f5d7b3778b3b881d3f66a4d33722b35e438f98d7b05",
        byteSize: 156004,
        triangleCount: 2912,
      }],
      budget: { maxTriangles: 5000, maxTextureBytes: 1048576, maxTextureDimension: 1024 },
      tags: ["phase1-review", "interaction-prop", "buddha-statue"],
      updatedAt: "2026-11-29T00:00:00+07:00",
    },
    {
      id: "prop_incense_burner",
      version: 1,
      category: "prop",
      tier: "PROP",
      status: "PROCEDURAL_BASE",
      dependencies: [],
      sourceBlend: "blender/projects/phase1_interaction_assets_v4_textured.blend",
      variants: [{
        id: "main",
        kind: "visual",
        uri: "/assets/props/incense_burner.glb",
        sha256: "6d93905de857327a87c9338c241bb90a73eb18590d148141410251bf78a4806f",
        byteSize: 98984,
        triangleCount: 3448,
      }],
      budget: { maxTriangles: 5000, maxTextureBytes: 1048576, maxTextureDimension: 1024 },
      tags: ["phase1-review", "interaction-prop", "incense"],
      updatedAt: "2026-11-29T00:00:00+07:00",
    },
    {
      id: "prop_altar_main",
      version: 1,
      category: "prop",
      tier: "PROP",
      status: "PROCEDURAL_BASE",
      dependencies: [],
      sourceBlend: "blender/projects/phase1_interaction_assets_v4_textured.blend",
      variants: [{
        id: "main",
        kind: "visual",
        uri: "/assets/props/altar_main.glb",
        sha256: "3090f67b933ee25ece859279ebbc6a7b6c98564160aec4361c6eb32d5b7528bc",
        byteSize: 78728,
        triangleCount: 1468,
      }],
      budget: { maxTriangles: 5000, maxTextureBytes: 1048576, maxTextureDimension: 1024 },
      tags: ["phase1-review", "interaction-prop", "altar"],
      updatedAt: "2026-11-29T00:00:00+07:00",
    },
  ],
};

export function validateAssetRegistry(input: unknown) {
  return assetRegistrySchema.safeParse(input);
}

export function resolveRegisteredAsset(id: string, registry: AssetRegistryDocument = ASSET_REGISTRY) {
  return registry.assets.find((asset) => asset.id === id);
}
