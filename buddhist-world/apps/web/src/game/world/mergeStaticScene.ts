import { Group, Mesh, type Material, type Object3D } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

interface GeometryBatch {
  material: Material;
  geometries: import("three").BufferGeometry[];
}

/**
 * Merge a static, non-skinned GLTF scene into one draw call per material.
 * Returns null when the source contains features that cannot be merged safely;
 * callers should then render the untouched scene.
 */
export function mergeStaticSceneByMaterial(source: Object3D): Group | null {
  source.updateMatrixWorld(true);
  const batches = new Map<string, GeometryBatch>();

  let unsupported = false;
  source.traverse((object) => {
    if (unsupported || !(object as Mesh).isMesh) return;
    const mesh = object as Mesh;
    if (
      (mesh as Mesh & { isSkinnedMesh?: boolean }).isSkinnedMesh ||
      Array.isArray(mesh.material) ||
      Object.keys(mesh.geometry.morphAttributes).length > 0
    ) {
      unsupported = true;
      return;
    }

    const material = mesh.material as Material;
    const geometry = mesh.geometry.clone();
    geometry.applyMatrix4(mesh.matrixWorld);
    const batch = batches.get(material.uuid) ?? { material, geometries: [] };
    batch.geometries.push(geometry);
    batches.set(material.uuid, batch);
  });

  if (unsupported || batches.size === 0) {
    for (const batch of batches.values()) batch.geometries.forEach((geometry) => geometry.dispose());
    return null;
  }

  const mergedBatches: Array<{ geometry: import("three").BufferGeometry; material: Material }> = [];
  for (const batch of batches.values()) {
    const geometry = mergeGeometries(batch.geometries, false);
    if (!geometry) {
      mergedBatches.forEach((item) => item.geometry.dispose());
      for (const pending of batches.values()) pending.geometries.forEach((item) => item.dispose());
      return null;
    }
    mergedBatches.push({ geometry, material: batch.material });
  }
  for (const batch of batches.values()) batch.geometries.forEach((geometry) => geometry.dispose());

  const mergedRoot = new Group();
  mergedRoot.name = "merged-static-scene";
  for (const batch of mergedBatches) {
    batch.geometry.computeBoundingSphere();
    const mesh = new Mesh(batch.geometry, batch.material);
    mesh.castShadow = true;
    mesh.receiveShadow = false;
    mergedRoot.add(mesh);
  }
  return mergedRoot;
}
