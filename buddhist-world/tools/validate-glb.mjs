// Validate exported GLB files and their PBR/UV contract.
// Usage: pnpm validate:glb -- <file.glb|directory> [--character] [--npc] [--collision] [--strict-pbr] [--budget hero|architecture|environment|vegetation|character|prop] [--allow-empty]
import { NodeIO } from "@gltf-transform/core";
import { closeSync, existsSync, openSync, readFileSync, readdirSync, readSync, statSync } from "node:fs";
import { join, extname } from "node:path";
import { inspectPbrMaterial } from "./glb-pbr-policy.mjs";
import { evaluateAssetBudget, resolveAssetBudget } from "./asset-budget-policy.mjs";

const args = process.argv.slice(2);
const isNpc = args.includes("--npc");
const isCollision = args.includes("--collision");
const isChar = args.includes("--character") || isNpc;
const strictPbr = args.includes("--strict-pbr");
const allowEmpty = args.includes("--allow-empty");
const budgetIndex = args.indexOf("--budget");
const budgetName = budgetIndex >= 0 ? args[budgetIndex + 1] : undefined;
if (budgetIndex >= 0 && (!budgetName || budgetName.startsWith("--"))) {
  console.error("Missing value for --budget.");
  process.exit(2);
}
const assetBudget = budgetName ? resolveAssetBudget(budgetName) : undefined;
if (budgetName && !assetBudget) {
  console.error(`Unknown asset budget: ${budgetName}. Use hero, architecture, environment, vegetation, character or prop.`);
  process.exit(2);
}
const target = args.find((arg) => !arg.startsWith("--"));
if (!target) {
  console.error("Thiếu đường dẫn GLB hoặc thư mục asset.");
  process.exit(2);
}

const MAX_MB = isChar ? 8 : 15;
const MAX_TEX = isChar ? 4096 : 2048;
const REQUIRED_MOTIONS = {
  Idle: ["idle", "stand", "standing", "breath"],
  Walk: ["walk", "walking"],
  Run: ["run", "running", "sprint"],
  Jump: ["jump", "jumping", "fall", "falling", "air"],
};
const normalize = (name) => name.toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * Smoke-check Meshopt-compressed GLBs when glTF-Transform has no registered
 * EXT_meshopt decoder. This validates the GLB container and compressed ranges;
 * Three.js/Drei performs the actual geometry decode at runtime.
 */
function inspectMeshoptCompressedContainer(file) {
  const data = readFileSync(file);
  if (data.toString("ascii", 0, 4) !== "glTF" || data.readUInt32LE(4) !== 2 || data.readUInt32LE(8) !== data.length) {
    throw new Error("invalid GLB header or declared length");
  }
  let offset = 12;
  let json = null;
  let binaryLength = 0;
  while (offset + 8 <= data.length) {
    const chunkLength = data.readUInt32LE(offset);
    const chunkType = data.readUInt32LE(offset + 4);
    const chunkStart = offset + 8;
    const chunkEnd = chunkStart + chunkLength;
    if (chunkEnd > data.length) throw new Error("GLB chunk exceeds file boundary");
    if (chunkType === 0x4E4F534A) json = JSON.parse(data.toString("utf8", chunkStart, chunkEnd).replace(/\\u0000+$/g, "").trim());
    if (chunkType === 0x004E4942) binaryLength = chunkLength;
    offset = chunkEnd;
  }
  if (offset !== data.length || !json || !Array.isArray(json.bufferViews)) {
    throw new Error("GLB chunk table or JSON chunk is invalid");
  }
  const name = "EXT_meshopt_compression";
  if (!(json.extensionsUsed ?? []).includes(name)) throw new Error("missing EXT_meshopt_compression declaration");
  const views = json.bufferViews.filter((view) => view.extensions?.[name]);
  if (views.length === 0) throw new Error("Meshopt extension declared without compressed bufferViews");
  for (const [index, view] of views.entries()) {
    const ext = view.extensions[name];
    const uint = (value) => Number.isSafeInteger(value) && value >= 0;
    if (!uint(ext.buffer) || ext.buffer !== 0 || !uint(ext.byteOffset ?? 0) ||
        !uint(ext.byteLength) || !uint(ext.byteStride) || ext.byteStride === 0 ||
        !uint(ext.count) || ext.count === 0 ||
        (ext.mode && !["ATTRIBUTES", "TRIANGLES", "INDICES"].includes(ext.mode))) {
      throw new Error(`invalid Meshopt metadata in bufferView ${index}`);
    }
    if ((ext.byteOffset ?? 0) + ext.byteLength > binaryLength) {
      throw new Error(`compressed bufferView ${index} exceeds GLB BIN chunk`);
    }
  }
  return { compressedViews: views.length };
}

function collectGlbs(path) {
  if (!existsSync(path)) return [];
  const info = statSync(path);
  if (info.isFile()) return extname(path).toLowerCase() === ".glb" ? [path] : [];
  return readdirSync(path, { withFileTypes: true }).flatMap((entry) => {
    const child = join(path, entry.name);
    if (entry.isDirectory()) return collectGlbs(child);
    return entry.isFile() && extname(entry.name).toLowerCase() === ".glb" ? [child] : [];
  });
}

const candidates = collectGlbs(target);
function isGitLfsPointer(file) {
  // Read only the pointer header: real assets can be hundreds of megabytes.
  const descriptor = openSync(file, "r");
  try {
    const header = Buffer.alloc(96);
    const bytesRead = readSync(descriptor, header, 0, header.length, 0);
    return header.subarray(0, bytesRead).toString("utf8")
      .startsWith("version https://git-lfs.github.com/spec/v1");
  } finally {
    closeSync(descriptor);
  }
}
const lfsPointers = candidates.filter(isGitLfsPointer);
const files = candidates.filter((file) => !lfsPointers.includes(file));
for (const file of lfsPointers) {
  console.warn("DEFERRED " + file + " | Git LFS pointer, not a GLB payload | hydrate with git lfs pull before validation");
}
if (lfsPointers.length > 0) {
  const paths = lfsPointers.map((file) => `  - ${file}`).join("\n");
  console.error(
    `Tìm thấy ${lfsPointers.length} Git LFS pointer chưa hydrate trong ${target}. ` +
    `Không thể coi thư mục này là rỗng hoặc nghiệm thu GLB. Chạy "git lfs pull" rồi xác thực lại:\n${paths}`,
  );
  process.exit(2);
}
if (files.length === 0) {
  const message = `Không tìm thấy GLB payload đã hydrate trong: ${target}`;
  if (allowEmpty) {
    console.warn(`SKIP: ${message} (chưa có asset để nghiệm thu)`);
    process.exit(0);
  }
  console.error(message);
  process.exit(2);
}

const io = new NodeIO();
let failed = 0;
let deferred = 0;
for (const file of files) {
  const errors = [];
  const warnings = [];
  try {
    const mb = statSync(file).size / 1048576;
    if (mb > MAX_MB) warnings.push(`dung lượng ${mb.toFixed(1)} MB > ${MAX_MB} MB`);
    const document = await io.read(file);
    const root = document.getRoot();
    if (root.listScenes().length === 0) errors.push("không có scene");
    if (root.listNodes().length === 0) errors.push("không có node");
    if (root.listMeshes().length === 0) errors.push("không có mesh");

    let triangles = 0;
    let texturedMaterials = 0;
    let maxTextureDimension = 0;
    for (const mesh of root.listMeshes()) {
      for (const primitive of mesh.listPrimitives()) {
        const indices = primitive.getIndices();
        const positions = primitive.getAttribute("POSITION");
        triangles += indices ? Math.floor(indices.getCount() / 3) : Math.floor((positions?.getCount() ?? 0) / 3);
        if (!positions || positions.getCount() === 0) errors.push(`mesh "${mesh.getName()}" thiếu POSITION`);
        if (!primitive.getAttribute("NORMAL")) {
          (strictPbr ? errors : warnings).push(`mesh "${mesh.getName()}" thiếu NORMAL`);
        }
        const material = primitive.getMaterial();
        if (!material && !isCollision) {
          errors.push(`mesh "${mesh.getName()}" không có material`);
        } else if (material && !isCollision) {
          const pbr = inspectPbrMaterial(material, Boolean(primitive.getAttribute("TEXCOORD_0")), strictPbr);
          errors.push(...pbr.errors.map((message) => `mesh "${mesh.getName()}": ${message}`));
          warnings.push(...pbr.warnings.map((message) => `mesh "${mesh.getName()}": ${message}`));
          texturedMaterials += pbr.textureCount > 0 ? 1 : 0;
        }
      }
    }

    for (const texture of root.listTextures()) {
      const size = texture.getSize();
      if (size) maxTextureDimension = Math.max(maxTextureDimension, ...size);
      if (size && Math.max(...size) > MAX_TEX) {
        warnings.push(`texture "${texture.getName()}" ${size.join("x")} > ${MAX_TEX}`);
      }
      const image = texture.getImage();
      if (!image || image.byteLength === 0) errors.push(`texture "${texture.getName()}" has no embedded image data`);
    }

    if (assetBudget) {
      errors.push(...evaluateAssetBudget({
        budget: assetBudget,
        triangles,
        maxTextureDimension,
        fileBytes: statSync(file).size,
      }).map((message) => `asset budget (${budgetName}): ${message}`));
    }

    const animations = root.listAnimations().map((animation) => animation.getName());
    if (isCollision) {
      if (root.listSkins().length) errors.push("collision GLB must not contain skins");
      if (animations.length) errors.push("collision GLB must not contain animation clips");
      if (root.listTextures().length) errors.push("collision GLB must not contain textures");
      if (triangles > 50000) errors.push(`collision mesh has ${triangles} triangles; simplify below 50000`);
    }
    if (isChar) {
      if (root.listSkins().length === 0) errors.push("không có skin/skeleton");
      const jointNames = new Set(root.listSkins().flatMap((skin) => skin.listJoints().map((joint) => normalize(joint.getName()))));
      if (![...jointNames].some((name) => name === "root" || name.endsWith("root"))) {
        errors.push("skeleton thiếu root bone");
      }
      const normalizedAnimations = animations.map(normalize);
      const npcMotions = {
        Idle: ["idle", "stand", "standing", "breath"],
        Walk: ["walk", "walking"],
        Talk: ["talk", "talking", "gesture", "greeting"],
        Pray: ["pray", "praying", "meditation", "meditate"],
        Work: ["work", "working", "sweep", "sweeping"],
        Rest: ["rest", "sleep", "sitting", "sit"],
      };
      const requiredMotions = isNpc ? npcMotions : REQUIRED_MOTIONS;
      for (const [motion, aliases] of Object.entries(requiredMotions)) {
        if (!normalizedAnimations.some((name) => aliases.some((alias) => name.includes(alias)))) {
          errors.push(`thiếu animation ${motion} (chấp nhận alias Blender/Mixamo)`);
        }
      }
    }

    console.log(`${errors.length ? "FAIL" : "OK  "} ${file} | ${mb.toFixed(2)} MB | ${Math.round(triangles)} tris | ${root.listMaterials().length} mat | ${texturedMaterials} textured mat | ${root.listTextures().length} tex | anim: ${animations.join(",") || "-"}`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/Missing required extension, ["']EXT_meshopt_compression["']/.test(message)) {
      try {
        const result = inspectMeshoptCompressedContainer(file);
        deferred += 1;
        console.warn(`DEFERRED ${file} | valid Meshopt GLB container | ${result.compressedViews} compressed bufferViews | geometry decode delegated to Three.js runtime`);
      } catch (containerError) {
        errors.push(containerError instanceof Error ? containerError.message : String(containerError));
      }
    } else {
      errors.push(message);
    }
  }

  errors.forEach((error) => console.error("   ✗", error));
  warnings.forEach((warning) => console.warn("   !", warning));
  if (errors.length) failed += 1;
}
console.log(`GLB validation: ${files.length - failed - deferred}/${files.length} fully parsed, ${deferred} Meshopt-compressed container(s) deferred to runtime decode, ${lfsPointers.length} Git LFS pointer(s) not parsed${strictPbr ? " (strict PBR)" : ""}`);
process.exit(failed ? 1 : 0);
