import { readdirSync, statSync, existsSync } from "node:fs";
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
const glbs = files.filter((file) => file.toLowerCase().endsWith(".glb"));
const blends = files.filter((file) => file.toLowerCase().endsWith(".blend"));
const textures = files.filter((file) => /\.(png|jpe?g|tif{1,2}|exr|webp|ktx2)$/i.test(file));
const inventory = expected.map(({ asset, aliases }) => {
  const byRuntimePriority = [...glbs].sort((left, right) => {
    const leftRuntime = relative(root, left).replaceAll("\\", "/").startsWith("apps/web/public/assets/");
    const rightRuntime = relative(root, right).replaceAll("\\", "/").startsWith("apps/web/public/assets/");
    return Number(rightRuntime) - Number(leftRuntime);
  });
  const match = byRuntimePriority.find((file) => {
    const filename = file.split(/[\\/]/).at(-1)?.toLowerCase() ?? "";
    return aliases.some((alias) => filename.includes(alias));
  });
  return {
    asset,
    status: match ? "GLB_PRESENT_REQUIRES_VALIDATION" : "MISSING_REQUIRED_GLB",
    path: match ? relative(root, match).replaceAll("\\", "/") : null,
  };
});
const missingExpected = inventory.filter((entry) => entry.status !== "GLB_PRESENT_REQUIRES_VALIDATION");
const report = {
  generatedAt: new Date().toISOString(),
  scope: directories,
  counts: { scannedFiles: files.length, glb: glbs.length, blend: blends.length, textures: textures.length },
  productionReadiness: missingExpected.length === 0 && textures.length > 0
    ? "ASSET_PAYLOADS_FOUND_VALIDATION_REQUIRED"
    : "BLOCKED_MISSING_REQUIRED_ASSETS",
  requiredAssets: inventory,
  missingRequiredAssets: missingExpected.map((entry) => entry.asset),
  files: files.map((file) => ({ path: relative(root, file).replaceAll("\\", "/"), bytes: statSync(file).size })),
};
console.log(JSON.stringify(report, null, 2));

if (strict && (glbs.length === 0 || missingExpected.length > 0 || textures.length === 0)) {
  console.error("Asset readiness gate failed: required production GLB assets and at least one texture set must be committed.");
  process.exitCode = 1;
}
