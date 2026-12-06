// Validate GLB skeletons for the branch-bone wind contract.
// Usage: pnpm validate:branch-rig -- <file.glb|directory> [--allow-empty]
import { NodeIO } from "@gltf-transform/core";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { extname, join } from "node:path";
import { inspectBranchRig } from "./branch-rig-policy.mjs";

const target = process.argv.slice(2).find((arg) => !arg.startsWith("--"));
const allowEmpty = process.argv.includes("--allow-empty");
if (!target) {
  console.error("Missing GLB file or directory.");
  process.exit(2);
}
function collect(path) {
  if (!existsSync(path)) return [];
  const info = statSync(path);
  if (info.isFile()) return extname(path).toLowerCase() === ".glb" ? [path] : [];
  return readdirSync(path, { withFileTypes: true }).flatMap((entry) => {
    const child = join(path, entry.name);
    return entry.isDirectory() ? collect(child) : entry.isFile() && extname(entry.name).toLowerCase() === ".glb" ? [child] : [];
  });
}
const files = collect(target);
if (!files.length) {
  if (allowEmpty) {
    console.warn(`SKIP: no GLB files in ${target}; branch rig asset acceptance is pending.`);
    process.exit(0);
  }
  console.error(`No GLB files in ${target}`);
  process.exit(2);
}
function inspectUnskinnedMeshoptGlb(file) {
  const data = readFileSync(file);
  if (data.toString("ascii", 0, 4) !== "glTF" || data.readUInt32LE(4) !== 2 || data.readUInt32LE(8) !== data.length) {
    throw new Error("invalid GLB header or declared length");
  }
  let offset = 12;
  let json = null;
  let binaryLength = 0;
  while (offset + 8 <= data.length) {
    const length = data.readUInt32LE(offset);
    const type = data.readUInt32LE(offset + 4);
    const start = offset + 8;
    const end = start + length;
    if (end > data.length) throw new Error("GLB chunk exceeds file boundary");
    if (type === 0x4E4F534A) json = JSON.parse(data.toString("utf8", start, end).trim());
    if (type === 0x004E4942) binaryLength = length;
    offset = end;
  }
  if (offset !== data.length || !json || !Array.isArray(json.bufferViews)) {
    throw new Error("GLB chunk table or JSON chunk is invalid");
  }
  const extension = "EXT_meshopt_compression";
  if (!(json.extensionsUsed ?? []).includes(extension) ||
      !json.bufferViews.some((view) => view.extensions?.[extension])) {
    throw new Error("Meshopt extension metadata is missing");
  }
  for (const [index, view] of json.bufferViews.entries()) {
    const ext = view.extensions?.[extension];
    if (!ext) continue;
    const valid = (value) => Number.isSafeInteger(value) && value >= 0;
    if (ext.buffer !== 0 || !valid(ext.byteOffset ?? 0) || !valid(ext.byteLength) ||
        !valid(ext.byteStride) || ext.byteStride === 0 || !valid(ext.count) || ext.count === 0 ||
        (ext.byteOffset ?? 0) + ext.byteLength > binaryLength) {
      throw new Error(`invalid Meshopt metadata in bufferView ${index}`);
    }
  }
  if ((json.skins ?? []).length > 0) {
    throw new Error("Meshopt GLB contains skins but could not be decoded for rig inspection");
  }
  return true;
}

const io = new NodeIO();
let failures = 0;
for (const file of files) {
  try {
    const root = (await io.read(file)).getRoot();
    const skins = root.listSkins();
    if (!skins.length) {
      console.log(`SKIP ${file}: no skinned rigs`);
      continue;
    }
    const joints = [...new Set(skins.flatMap((skin) => skin.listJoints().map((joint) => joint.getName())))];
    const primitives = root.listMeshes().flatMap((mesh) => mesh.listPrimitives())
      .filter((primitive) => primitive.getAttribute("JOINTS_0") || primitive.getAttribute("WEIGHTS_0"))
      .map((primitive) => ({
        hasJoints: Boolean(primitive.getAttribute("JOINTS_0")),
        hasWeights: Boolean(primitive.getAttribute("WEIGHTS_0")),
      }));
    const result = inspectBranchRig({ joints, primitives });
    if (!result.valid) {
      failures += 1;
      console.error(`FAIL ${file}`);
      result.errors.forEach((error) => console.error("  -", error));
    } else {
      console.log(`PASS ${file} | ${joints.length} joints | ${primitives.length} skinned primitives`);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message.includes('Missing required extension, "EXT_meshopt_compression"')) {
      try {
        inspectUnskinnedMeshoptGlb(file);
        console.log(`DEFERRED ${file}: structurally valid Meshopt GLB; JSON declares no skinned rigs (geometry decode remains a runtime check)`);
        continue;
      } catch (inspectionError) {
        failures += 1;
        console.error(`FAIL ${file}: ${inspectionError instanceof Error ? inspectionError.message : String(inspectionError)}`);
        continue;
      }
    }
    failures += 1;
    console.error(`FAIL ${file}: ${message}`);
  }
}
console.log(`Branch rig validation: ${files.length - failures}/${files.length} passed`);
process.exit(failures ? 1 : 0);
