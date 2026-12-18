import { readdirSync, statSync, existsSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

const root = process.cwd();
const strict = process.argv.includes("--strict");
const directories = [
  "apps/web/public/assets/models",
  "apps/web/public/assets/textures",
  "apps/web/public/assets/environments",
  "apps/web/public/assets/characters",
  "apps/web/public/assets/props",
  "apps/web/public/assets/vegetation",
  "apps/web/public/assets/animal",
  "blender",
];
const expected = [
  { asset: "temple_gate", aliases: ["hero_tam_quan", "tam_quan", "temple_gate"] },
  { asset: "main_hall", aliases: ["hero_main_hall", "main_hall", "chinh_dien"] },
  // District architecture is part of the first playable precinct, not optional background art.
  { asset: "bell_pavilion", aliases: ["district_bell_pavilion"] },
  { asset: "drum_pavilion", aliases: ["district_drum_pavilion"] },
  { asset: "monk_quarters", aliases: ["district_monk_quarters"] },
  { asset: "sutra_library", aliases: ["district_sutra_library"] },
  { asset: "stone_pagoda", aliases: ["district_stone_pagoda"] },
  { asset: "buddha_statue", aliases: ["buddha_statue", "buddha"] },
  { asset: "bell", aliases: ["bell_main"] },
  { asset: "incense_burner", aliases: ["incense_burner"] },
  { asset: "bodhi_tree", aliases: ["hero_bodhi_tree", "bodhi_tree"] },
  { asset: "lotus", aliases: ["lotus_ecosystem", "lotus_blossom", "lotus"] },
  { asset: "robinia_trees", aliases: ["tree_robinia"] },
  { asset: "bamboo_grove", aliases: ["bamboo"] },
  {
    asset: "fizz_sea_animal",
    aliases: ["fizz_sea"],
    rejectNodeNamePatterns: [/(bruce|dance|walker|preview)/i],
  },
  { asset: "monk_character", aliases: ["char_main_monk", "monk_character", "monk_hero"] },
];

function walk(path) {
  if (!existsSync(path)) return [];
  return readdirSync(path, { withFileTypes: true }).flatMap((entry) => {
    const absolute = join(path, entry.name);
    return entry.isDirectory() ? walk(absolute) : [absolute];
  });
}

function readGlbJson(file) {
  const bytes = readFileSync(file);
  if (bytes.length < 20 || bytes.toString("ascii", 0, 4) !== "glTF" || bytes.readUInt32LE(4) !== 2) {
    return null;
  }

  let offset = 12;
  while (offset + 8 <= bytes.length) {
    const chunkLength = bytes.readUInt32LE(offset);
    const chunkType = bytes.readUInt32LE(offset + 4);
    const chunkStart = offset + 8;
    const chunkEnd = chunkStart + chunkLength;
    if (chunkEnd > bytes.length) return null;
    if (chunkType === 0x4e4f534a) {
      try {
        return JSON.parse(bytes.toString("utf8", chunkStart, chunkEnd).replace(/\0+$/u, "").trim());
      } catch {
        return null;
      }
    }
    offset = chunkEnd;
  }
  return null;
}

const files = directories.flatMap((directory) => walk(join(root, directory)));
const glbCandidates = files.filter((file) => file.toLowerCase().endsWith(".glb"));
const isGitLfsPointer = (file) => readFileSync(file).subarray(0, 96).toString("utf8")
  .startsWith("version https://git-lfs.github.com/spec/v1");
const lfsPointers = glbCandidates.filter(isGitLfsPointer);
const glbs = glbCandidates.filter((file) => !lfsPointers.includes(file));
const blends = files.filter((file) => file.toLowerCase().endsWith(".blend"));
const textures = files.filter((file) => /\.(png|jpe?g|tif{1,2}|exr|webp|ktx2)$/i.test(file));
const byRuntimePriority = (items) => [...items].sort((left, right) => {
  const leftRuntime = relative(root, left).replaceAll("\\", "/").startsWith("apps/web/public/assets/");
  const rightRuntime = relative(root, right).replaceAll("\\", "/").startsWith("apps/web/public/assets/");
  return Number(rightRuntime) - Number(leftRuntime);
});
const findExpected = (items, aliases) => byRuntimePriority(items).find((file) => {
  const filename = file.split(/[\\/]/).at(-1)?.toLowerCase() ?? "";
  return aliases.some((alias) => filename.includes(alias));
});
const inventory = expected.map(({ asset, aliases, rejectNodeNamePatterns = [] }) => {
  const match = findExpected(glbs, aliases);
  const pointer = match ? null : findExpected(lfsPointers, aliases);
  const gltf = match && rejectNodeNamePatterns.length > 0 ? readGlbJson(match) : null;
  // Inspect all named glTF collections, not only nodes: animation clips, meshes and
  // materials can expose a wrongly-labelled export (e.g. a dance preview as an animal).
  const namedCollections = ["nodes", "meshes", "animations", "materials", "skins", "scenes"];
  const namedEntries = namedCollections.flatMap((collection) =>
    (Array.isArray(gltf?.[collection]) ? gltf[collection] : [])
      .map((entry) => ({ collection, name: entry?.name }))
      .filter((entry) => typeof entry.name === "string" && entry.name.trim().length > 0),
  );
  const rejectedEntries = namedEntries.filter(({ name }) =>
    rejectNodeNamePatterns.some((pattern) => pattern.test(name)),
  );
  const rejected = rejectedEntries.length > 0;
  // A parsed GLB with no named scene/content entries is insufficient identity evidence.
  const contentUnverified = Boolean(
    match && rejectNodeNamePatterns.length > 0 && (!gltf || namedEntries.length === 0),
  );
  return {
    asset,
    status: rejected ? "REJECTED_WRONG_ASSET_CONTENT"
      : contentUnverified ? "CONTENT_UNVERIFIED"
      : match ? "GLB_PRESENT_REQUIRES_VALIDATION"
      : pointer ? "GIT_LFS_POINTER_NOT_HYDRATED"
      : "MISSING_REQUIRED_GLB",
    path: match || pointer ? relative(root, match ?? pointer).replaceAll("\\", "/") : null,
    ...(rejected ? { rejectedEntries } : {}),
    ...(match && rejectNodeNamePatterns.length > 0 ? { inspectedNamedEntries: namedEntries } : {}),
  }
});
const missingExpected = inventory.filter((entry) => entry.status !== "GLB_PRESENT_REQUIRES_VALIDATION");
const report = {
  generatedAt: new Date().toISOString(),
  scope: directories,
  counts: { scannedFiles: files.length, glb: glbs.length, gitLfsPointers: lfsPointers.length, blend: blends.length, textures: textures.length },
  productionReadiness: missingExpected.length === 0 && textures.length > 0
    ? "ASSET_PAYLOADS_FOUND_VALIDATION_REQUIRED"
    : "BLOCKED_MISSING_REQUIRED_ASSETS",
  requiredAssets: inventory,
  missingRequiredAssets: missingExpected.map((entry) => entry.asset),
  rejectedAssetCandidates: inventory.filter((entry) => entry.status === "REJECTED_WRONG_ASSET_CONTENT"),
  unverifiedAssetCandidates: inventory.filter((entry) => entry.status === "CONTENT_UNVERIFIED"),
  unhydratedLfsAssets: inventory.filter((entry) => entry.status === "GIT_LFS_POINTER_NOT_HYDRATED").map((entry) => ({ asset: entry.asset, path: entry.path })),
  files: files.map((file) => ({ path: relative(root, file).replaceAll("\\", "/"), bytes: statSync(file).size })),
};
console.log(JSON.stringify(report, null, 2));

if (strict && (glbs.length === 0 || missingExpected.length > 0 || textures.length === 0)) {
  console.error("Asset readiness gate failed: required production GLB assets and at least one texture set must be committed.");
  process.exitCode = 1;
}
