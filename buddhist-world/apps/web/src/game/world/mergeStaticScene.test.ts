import { Box3, BoxGeometry, Group, Mesh, MeshStandardMaterial, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { mergeStaticSceneByMaterial } from "./mergeStaticScene";

describe("mergeStaticSceneByMaterial", () => {
  it("merges static meshes by material while preserving world transforms", () => {
    const material = new MeshStandardMaterial();
    const source = new Group();
    const first = new Mesh(new BoxGeometry(1, 1, 1), material);
    first.position.set(2, 0, 0);
    const second = new Mesh(new BoxGeometry(1, 1, 1), material);
    second.position.set(-2, 0, 0);
    source.add(first, second);

    const merged = mergeStaticSceneByMaterial(source);
    expect(merged).not.toBeNull();
    expect(merged!.children).toHaveLength(1);
    const mesh = merged!.children[0] as Mesh;
    const bounds = new Box3().setFromObject(mesh);
    expect(bounds.min.x).toBeCloseTo(-2.5);
    expect(bounds.max.x).toBeCloseTo(2.5);
    mesh.geometry.dispose();
    first.geometry.dispose();
    second.geometry.dispose();
    material.dispose();
  });

  it("reduces a 76-mesh foliage scene to one draw batch per material", () => {
    const materials = Array.from({ length: 4 }, () => new MeshStandardMaterial());
    const source = new Group();
    for (let index = 0; index < 76; index += 1) {
      const mesh = new Mesh(new BoxGeometry(0.25, 1, 0.25), materials[index % materials.length]!);
      mesh.position.set(index % 19, 0, Math.floor(index / 19));
      source.add(mesh);
    }

    const merged = mergeStaticSceneByMaterial(source);
    expect(merged).not.toBeNull();
    expect(merged!.children).toHaveLength(4);
    expect(merged!.children.every((child) => (child as Mesh).isMesh)).toBe(true);

    merged!.traverse((object) => {
      const mesh = object as Mesh;
      if (mesh.isMesh) mesh.geometry.dispose();
    });
    source.traverse((object) => {
      const mesh = object as Mesh;
      if (mesh.isMesh) mesh.geometry.dispose();
    });
    materials.forEach((material) => material.dispose());
  });

  it("returns null for skinned or multi-material meshes rather than corrupting them", () => {
    const source = new Group();
    const mesh = new Mesh(new BoxGeometry(), [new MeshStandardMaterial(), new MeshStandardMaterial()]);
    source.add(mesh);
    expect(mergeStaticSceneByMaterial(source)).toBeNull();
    mesh.geometry.dispose();
    mesh.material.forEach((material) => material.dispose());
  });
});
