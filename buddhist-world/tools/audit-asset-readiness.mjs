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
  "blender",
];
const expected = [
  { asset: "temple_gate", aliases: ["hero_tam_quan", "tam_quan", "temple_gate"] },
  { asset: "main_hall", aliases: ["hero_main_hall", "main_hall", "chinh_dien"] },
  { asset: "buddha_statue", aliases: ["buddha_statue", "buddha"] },
  { asset: "bell", aliases: ["bell_main"] },
  { asset: "incense_burner", aliases: ["incense_burner"] },
  { asset: "bodhi_tree", aliases: ["hero_bodhi_tree", "bodhi_tree"] },
  { asset: "lotus", aliases: ["lotus_ecosystem", "lotus_blossom", "lotus"] },
  { asset: "robinia_trees", aliases: ["tree_robinia"] },
  { asset: "bamboo_grove", aliases: ["bamboo"] },
  { asset: "fizz_sea_animal", aliases: ["fizz_sea"] },
  { asset: "monk_character", aliases: ["char_main_monk", "monk_character", "monk_hero"] },
];

function walk(path) {
  if (!existsSync(path)) return [];
  return readdirSync(path, { withFileTypes: true }).flatMap((entry) => {
    const absolute = join(path, entry.name);
    return entry.isDirectory() ? walk(absolute) : [absolute];
  });
}

const files = directories.flatMap((directory) => walk(join(root, directory)));
const glbCandidates = files.filter((file) => file.toLowerCase().endsWith(".glb"));
const isGitLfsPointer = (file) => readFileSync(file).subarray(0, 96).toString("utf8")
  .startsWith("version https://git-lfs.github.com/spec/v1");
const lfsPointers = glbCandidates.filter(isGitLfsPointer);
const glbs = glbCandidates.filter((file) => !lfsPointers.includes(file));
const blends = files.filter((file) => file.toLowerCase().endsWith(".blend"));
const textures = files.filter((file) => /\\.(png|jpe?g|tif{1,2}|exr|webp|ktx2)$/i.test(file));
const byRuntimePriority = (items) => [...items].sort((left, right) => {
  const leftRuntime = relative(root, left).replaceAll("\\\\", "/").startsWith("apps/web/public/assets/");
  const rightRuntime = relative(root, right).replaceAll("\\\\", "/").startsWith("apps/web/public/assets/");
  return Number(rightRuntime) - Number(leftRuntime);
});
const findExpected = (items, aliases) => byRuntimePriority(items).find((file) => {
  const filename = file.split(/[\\\\/]/).at(-1)?.toLowerCase() ?? "";
  return aliases.some((alias) => filename.includes(alias));
});
const inventory = expected.map(({ asset, aliases }) => {
  const match = findExpected(glbs, aliases);
  const pointer = match ? null : findExpected(lfsPointers, aliases);
  return {
    asset,
    status: match ? "GLB_PRESENT_REQUIRES_VALIDATION"
      : pointer ? "GIT_LFS_POINTER_NOT_HYDRATED"
      : "MISSING_REQUIRED_GLB",
    path: match || pointer ? relative(root, match ?? pointer).replaceAll("\\\\", "/") : null,
  };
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
  unhydratedLfsAssets: inventory.filter((entry) => entry.status === "GIT_LFS_POINTER_NOT_HYDRATED").map((entry) => ({ asset: entry.asset, path: entry.path })),
  files: files.map((file) => ({ path: relative(root, file).replaceAll("\\", "/"), bytes: statSync(file).size })),
};
console.log(JSON.stringify(report, null, 2));

if (strict && (glbs.length === 0 || missingExpected.length > 0 || textures.length === 0)) {
  console.error("Asset readiness gate failed: required production GLB assets and at least one texture set must be committed.");
  process.exitCode = 1;
}
