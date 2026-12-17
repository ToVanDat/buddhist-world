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

  it("returns null for skinned or multi-material meshes rather than corrupting them", () => {
    const source = new Group();
    const mesh = new Mesh(new BoxGeometry(), [new MeshStandardMaterial(), new MeshStandardMaterial()]);
    source.add(mesh);
    expect(mergeStaticSceneByMaterial(source)).toBeNull();
    mesh.geometry.dispose();
    mesh.material.forEach((material) => material.dispose());
  });
});
