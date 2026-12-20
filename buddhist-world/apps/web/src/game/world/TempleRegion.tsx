import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { CapsuleCollider, CuboidCollider, RigidBody, TrimeshCollider } from "@react-three/rapier";
import * as THREE from "three";
import { LotusPondWater, MountainRetreatWaterfall } from "./WaterSurface";
import { resolveWetSurfaceParameters, resolveWetnessIntensity } from "../lighting/WeatherReactiveMaterial";
import { WindSway } from "../lighting/WindSway";
import { useSettings } from "../../stores/settings";
import { useWorldEnvironment } from "../../stores/worldEnvironment";
import { TEMPLE_LAYOUT } from "@bw/shared";
import { TEMPLE_COLUMN_COLLIDER_RADIUS } from "../characters/locomotion";
import { TREE_LOD_DISTANCES, resolveGrassDensity, resolveGrassVisibleDistance } from "./vegetationQuality";
import { resolveTempleStairTread } from "./TempleProceduralGeometry";
import { resolveArchitectureSegments, resolveMountainColliderSegments, resolveMountainLodDistances, resolveMountainSegments } from "./assetQuality";
import { TempleRoofTileField } from "./TempleRoofTiles";
import { LotusPondDetails } from "./LotusPondDetails";
import { WaterWadingEffects } from "./WaterWadingEffects";
import { AmbientWildlife, CinematicAtmosphere, CinematicForest, CinematicTerrain } from "./CinematicLandscape";
import {
  createCurvedRoofGeometry,
  createOrganicCanopyGeometry,
  createOrganicRockGeometry,
  createOrganicTrunkGeometry,
  createMountainGeometry,
  createGrassPatchGeometry,
  createSurfaceNoiseTexture,
  createSurfaceNormalTexture,
  resolveCinematicTerrainHeight,
} from "./TempleProceduralGeometry";

/**
 * Asset-independent procedural replacement for the original primitive blockout.
 * Gameplay anchors and world-space placements are owned by the shared temple layout manifest.
 * Local geometry coordinates below each anchor remain local-space coordinates.
 */
type SurfaceMaps = {
  wood: THREE.DataTexture;
  roof: THREE.DataTexture;
  stone: THREE.DataTexture;
  ground: THREE.DataTexture;
  foliage: THREE.DataTexture;
  woodNormal: THREE.DataTexture;
  roofNormal: THREE.DataTexture;
  stoneNormal: THREE.DataTexture;
  groundNormal: THREE.DataTexture;
  foliageNormal: THREE.DataTexture;
};

function useSurfaceMaps(): SurfaceMaps {
  const maps = useMemo<SurfaceMaps>(() => {
    const wood = createSurfaceNoiseTexture(3, 128);
    const roof = createSurfaceNoiseTexture(7, 128);
    const stone = createSurfaceNoiseTexture(13, 128);
    const ground = createSurfaceNoiseTexture(19, 128);
    const foliage = createSurfaceNoiseTexture(23, 128);
    const woodNormal = createSurfaceNormalTexture(3, 128, 1.8);
    const roofNormal = createSurfaceNormalTexture(7, 128, 2.4);
    const stoneNormal = createSurfaceNormalTexture(13, 128, 2.1);
    const groundNormal = createSurfaceNormalTexture(19, 128, 1.35);
    const foliageNormal = createSurfaceNormalTexture(23, 128, 1.6);
    wood.repeat.set(2, 5);
    roof.repeat.set(5, 3);
    stone.repeat.set(3, 3);
    ground.repeat.set(2, 2);
    foliage.repeat.set(2, 2);
    [woodNormal, roofNormal, stoneNormal, foliageNormal].forEach((normal) => normal.repeat.set(3, 3));
    groundNormal.repeat.set(2, 2);
    return { wood, roof, stone, ground, foliage, woodNormal, roofNormal, stoneNormal, groundNormal, foliageNormal };
  }, []);

  useEffect(() => () => {
    Object.values(maps).forEach((texture) => texture.dispose());
  }, [maps]);

  return maps;
}

type TempleColumnSpec = { x: number; z: number; height: number };

function TempleColumnCollider({ x, z, height }: TempleColumnSpec) {
  // Round collision keeps the player from snagging on the square corners of
  // a box collider when brushing past the visually cylindrical wooden pillars.
  const radius = TEMPLE_COLUMN_COLLIDER_RADIUS;
  const halfSegment = Math.max(0, height / 2 - radius);
  return (
    <RigidBody type="fixed" colliders={false} position={[x, height / 2, z]}>
      <CapsuleCollider args={[halfSegment, radius]} />
    </RigidBody>
  );
}

/** Four shared visual batches replace per-column meshes; Rapier colliders stay independent. */
function TempleColumnBatch({ columns, wood }: { columns: TempleColumnSpec[]; wood: THREE.Texture }) {
  // Call sites construct column arrays inline. Depend on their numeric content,
  // not the transient array identity, so parent renders do not recreate GPU
  // buffers/materials and immediately dispose the previous batch.
  const columnsKey = columns.map(({ x, z, height }) => `${x},${z},${height}`).join("|");
  const stableColumns = useMemo<TempleColumnSpec[]>(
    () => columnsKey
      ? columnsKey.split("|").map((entry) => {
          const [x, z, height] = entry.split(",").map(Number) as [number, number, number];
          return { x, z, height };
        })
      : [],
    [columnsKey],
  );
  const batch = useMemo(() => {
    const shaftGeometry = new THREE.CylinderGeometry(0.31, 0.43, 1, 20, 1);
    const baseGeometry = new THREE.BoxGeometry(1, 1, 1);
    const capGeometry = new THREE.BoxGeometry(1, 1, 1);
    const ringGeometry = new THREE.TorusGeometry(0.39, 0.055, 8, 24);
    const shaftMaterial = new THREE.MeshStandardMaterial({ color: "#68472f", map: wood, roughness: 0.76, bumpMap: wood, bumpScale: 0.035 });
    const baseMaterial = new THREE.MeshStandardMaterial({ color: "#82745f", roughness: 0.9 });
    const capMaterial = new THREE.MeshStandardMaterial({ color: "#785437", map: wood, roughness: 0.72 });
    const ringMaterial = new THREE.MeshStandardMaterial({ color: "#9a7650", roughness: 0.62 });
    const shafts = new THREE.InstancedMesh(shaftGeometry, shaftMaterial, stableColumns.length);
    const bases = new THREE.InstancedMesh(baseGeometry, baseMaterial, stableColumns.length);
    const caps = new THREE.InstancedMesh(capGeometry, capMaterial, stableColumns.length);
    const rings = new THREE.InstancedMesh(ringGeometry, ringMaterial, stableColumns.length);
    const bracketGeometry = new THREE.BoxGeometry(1.28, 0.16, 0.22);
    const brackets = new THREE.InstancedMesh(bracketGeometry, capMaterial, stableColumns.length * 2);
    const dummy = new THREE.Object3D();

    stableColumns.forEach(({ x, z, height }, index) => {
      const shaftHeight = Math.max(1, height - 0.72);
      dummy.position.set(x, 0.34 + shaftHeight / 2, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, shaftHeight, 1);
      dummy.updateMatrix();
      shafts.setMatrixAt(index, dummy.matrix);

      dummy.position.set(x, 0.2, z);
      dummy.scale.set(1.05, 0.4, 1.05);
      dummy.updateMatrix();
      bases.setMatrixAt(index, dummy.matrix);

      dummy.position.set(x, height - 0.22, z);
      dummy.scale.set(0.98, 0.34, 0.98);
      dummy.updateMatrix();
      caps.setMatrixAt(index, dummy.matrix);

      dummy.position.set(x, height - 0.43, z);
      dummy.rotation.set(Math.PI / 2, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      rings.setMatrixAt(index, dummy.matrix);

      dummy.position.set(x, height - 0.58, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      brackets.setMatrixAt(index * 2, dummy.matrix);
      dummy.rotation.set(0, Math.PI / 2, 0);
      dummy.updateMatrix();
      brackets.setMatrixAt(index * 2 + 1, dummy.matrix);
    });

    const meshes = [shafts, bases, caps, rings, brackets];
    meshes.forEach((mesh) => {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    });
    return {
      meshes, geometries: [shaftGeometry, baseGeometry, capGeometry, ringGeometry, bracketGeometry],
      materials: [shaftMaterial, baseMaterial, capMaterial, ringMaterial],
    };
  }, [stableColumns, wood]);

  useEffect(() => () => {
    batch.geometries.forEach((geometry) => geometry.dispose());
    batch.materials.forEach((material) => material.dispose());
  }, [batch]);

  return <group name="instanced-temple-columns">{batch.meshes.map((mesh, index) => <primitive key={index} object={mesh} />)}</group>;
}

function CurvedRoof({
  width, depth, rise, y, color, texture, normalTexture,
}: {
  width: number; depth: number; rise: number; y: number; color: string; texture: THREE.Texture; normalTexture: THREE.Texture;
}) {
  const quality = useSettings((state) => state.quality);
  const [segmentsX, segmentsZ] = resolveArchitectureSegments(quality);
  const geometry = useMemo(
    () => createCurvedRoofGeometry({ width, depth, rise, eaveDrop: 0.2, cornerLift: 0.82, segmentsX, segmentsZ }),
    [width, depth, rise, segmentsX, segmentsZ],
  );
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <group position={[0, y, 0]}>
      <mesh geometry={geometry} castShadow receiveShadow>
        <meshStandardMaterial
          color={color}
          map={texture}
          roughness={0.82}
          metalness={0.035}
          bumpMap={texture}
          bumpScale={0.035}
          normalMap={normalTexture}
          normalScale={new THREE.Vector2(0.55, 0.55)}
          displacementMap={texture}
          displacementScale={0.012}
          displacementBias={-0.006}
          side={THREE.DoubleSide}
        />
      </mesh>
      <TempleRoofTileField width={width} depth={depth} rise={rise} texture={texture} />
      <mesh position={[0, rise + 0.34, 0]} rotation-x={Math.PI / 2} castShadow>
        <cylinderGeometry args={[0.19, 0.24, depth + 0.9, 12]} />
        <meshStandardMaterial color="#49342b" roughness={0.76} map={texture} />
      </mesh>
      {[-1, 1].map((side) => (
        <mesh key={side} position={[side * (width / 2 - 0.08), -0.04, 0]} castShadow>
          <boxGeometry args={[0.18, 0.26, depth + 0.35]} />
          <meshStandardMaterial color="#4d352b" roughness={0.8} />
        </mesh>
      ))}
    </group>
  );
}

function Gate({ maps, showProceduralVisuals }: { maps: SurfaceMaps; showProceduralVisuals: boolean }) {
  const columnX = [-5.15, -1.72, 1.72, 5.15];
  return (
    <group name="tam-quan-procedural" position={TEMPLE_LAYOUT.anchors.tamQuan} visible={showProceduralVisuals}>
      {/* The gate platform is a real walkable surface, not visual-only geometry. */}
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[6.1, 0.38, 2.6]} position={[0, 0.38, 0]} />
      </RigidBody>
      <mesh position={[0, 0.38, 0]} receiveShadow>
        <boxGeometry args={[12.2, 0.76, 5.2]} />
        <meshStandardMaterial color="#827966" map={maps.stone} roughness={0.94} bumpMap={maps.stone} bumpScale={0.08} />
      </mesh>
      {columnX.map((x, index) => (
        <TempleColumnCollider key={x} x={x} z={0} height={index === 0 || index === 3 ? 5.8 : 6.6} />
      ))}
      <TempleColumnBatch
        columns={columnX.map((x, index) => ({ x, z: 0, height: index === 0 || index === 3 ? 5.8 : 6.6 }))}
        wood={maps.wood}
      />
      <mesh position={[0, 6.45, 0]} castShadow receiveShadow>
        <boxGeometry args={[11.8, 0.55, 1.1]} />
        <meshStandardMaterial color="#573b2a" map={maps.wood} roughness={0.75} />
      </mesh>
      <mesh position={[0, 5.9, 0]} castShadow>
        <boxGeometry args={[10.8, 0.22, 1.45]} />
        <meshStandardMaterial color="#a18154" roughness={0.58} metalness={0.18} />
      </mesh>
      <CurvedRoof width={13.4} depth={5.9} rise={2.05} y={6.9} color="#654336" texture={maps.roof} normalTexture={maps.roofNormal} />
      <CurvedRoof width={8.2} depth={4.4} rise={1.2} y={8.95} color="#704b3a" texture={maps.roof} normalTexture={maps.roofNormal} />
      {[-3.35, 3.35].map((x) => (
        <group key={x} position={[x, 4.65, 0]}>
          <mesh castShadow>
            <boxGeometry args={[0.34, 1.15, 0.34]} />
            <meshStandardMaterial color="#8e6d43" roughness={0.62} metalness={0.2} />
          </mesh>
          <mesh position={[0, -0.68, 0]} castShadow>
            <cylinderGeometry args={[0.3, 0.42, 0.2, 8]} />
            <meshStandardMaterial color="#5b4030" roughness={0.75} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function MainHall({ maps, showProceduralVisuals }: { maps: SurfaceMaps; showProceduralVisuals: boolean }) {
  const frontColumns = [-7.2, -3.6, 3.6, 7.2];
  return (
    <group name="main-hall-procedural" position={TEMPLE_LAYOUT.anchors.mainHall} visible={showProceduralVisuals}>
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[10.2, 0.4, 7.2]} position={[0, 0.4, 0]} />
        <CuboidCollider args={[8.2, 3.2, 0.42]} position={[0, 3.5, -5.65]} />
        <CuboidCollider args={[0.42, 3, 4.7]} position={[-8, 3.5, -1.5]} />
        <CuboidCollider args={[0.42, 3, 4.7]} position={[8, 3.5, -1.5]} />
        <CuboidCollider args={[2.8, 3, 0.42]} position={[-5.4, 3.5, 3.55]} />
        <CuboidCollider args={[2.8, 3, 0.42]} position={[5.4, 3.5, 3.55]} />
        <CuboidCollider args={[2.6, 0.6, 0.42]} position={[0, 6.4, 3.55]} />
      </RigidBody>
      <mesh position={[0, 0.4, 0]} castShadow receiveShadow>
        <boxGeometry args={[20.4, 0.8, 14.4]} />
        <meshStandardMaterial color="#817968" map={maps.stone} roughness={0.92} bumpMap={maps.stone} bumpScale={0.09} />
      </mesh>
      {/* Split facade leaves a real walk-through opening instead of a dark decal on a solid wall. */}
      <mesh position={[0, 3.8, -5.65]} castShadow receiveShadow>
        <boxGeometry args={[16.4, 6.0, 0.8]} />
        <meshStandardMaterial color="#b8a98c" roughness={0.9} map={maps.stone} bumpMap={maps.stone} bumpScale={0.025} />
      </mesh>
      {[-8, 8].map((x) => (
        <mesh key={x} position={[x, 3.8, -1.5]} castShadow receiveShadow>
          <boxGeometry args={[0.8, 6.0, 9.4]} />
          <meshStandardMaterial color="#b8a98c" roughness={0.9} map={maps.stone} bumpMap={maps.stone} bumpScale={0.025} />
        </mesh>
      ))}
      {[-5.4, 5.4].map((x) => (
        <mesh key={x} position={[x, 3.8, 3.55]} castShadow receiveShadow>
          <boxGeometry args={[5.6, 6.0, 0.8]} />
          <meshStandardMaterial color="#b8a98c" roughness={0.9} map={maps.stone} bumpMap={maps.stone} bumpScale={0.025} />
        </mesh>
      ))}
      <mesh position={[0, 6.4, 3.55]} castShadow>
        <boxGeometry args={[5.2, 1.2, 0.8]} />
        <meshStandardMaterial color="#62452f" map={maps.wood} roughness={0.78} />
      </mesh>
      <mesh position={[0, 3.35, -5.18]} castShadow>
        <boxGeometry args={[5.2, 5.1, 0.12]} />
        <meshStandardMaterial color="#3d3026" roughness={0.88} />
      </mesh>
      {[
        ...frontColumns.map((x) => ({ x, z: 5.35, height: 6.8 })),
        ...[-7.2, 7.2].flatMap((x) => [-4.4, -0.8, 2.8].map((z) => ({ x, z, height: 6.2 }))),
      ].map((column, index) => <TempleColumnCollider key={index} {...column} />)}
      <TempleColumnBatch
        columns={[
          ...frontColumns.map((x) => ({ x, z: 5.35, height: 6.8 })),
          ...[-7.2, 7.2].flatMap((x) => [-4.4, -0.8, 2.8].map((z) => ({ x, z, height: 6.2 }))),
        ]}
        wood={maps.wood}
      />
      <mesh position={[0, 7.25, 5.45]} castShadow>
        <boxGeometry args={[17.4, 0.52, 0.72]} />
        <meshStandardMaterial color="#573a2a" map={maps.wood} roughness={0.76} />
      </mesh>
      <CurvedRoof width={22.5} depth={16.8} rise={3.2} y={8.25} color="#563a30" texture={maps.roof} normalTexture={maps.roofNormal} />
      <CurvedRoof width={17.2} depth={13.5} rise={2.35} y={10.65} color="#684637" texture={maps.roof} normalTexture={maps.roofNormal} />
      {/* Shared dimensions keep visible stone treads and Rapier support surfaces aligned. */}
      <RigidBody type="fixed" colliders={false}>
        {Array.from({ length: 6 }, (_, index) => {
          const tread = resolveTempleStairTread(index)!;
          return (
            <CuboidCollider
              key={index}
              args={[tread.width / 2, tread.colliderHalfHeight, tread.depth / 2]}
              position={[0, tread.colliderCenterY, tread.centerZ]}
            />
          );
        })}
      </RigidBody>
      {Array.from({ length: 6 }, (_, index) => {
        const tread = resolveTempleStairTread(index)!;
        return (
          <mesh key={index} position={[0, tread.meshCenterY, tread.centerZ]} castShadow receiveShadow>
            <boxGeometry args={[tread.width, tread.thickness, tread.depth]} />
            <meshStandardMaterial color="#8e8575" map={maps.stone} roughness={0.94} bumpMap={maps.stone} bumpScale={0.055} />
          </mesh>
        );
      })}
      {[-5.2, 5.2].map((x) => (
        <mesh key={x} position={[x, 2.3, 5.9]} castShadow>
          <boxGeometry args={[0.18, 2.7, 0.18]} />
          <meshStandardMaterial color="#a58a5a" roughness={0.52} metalness={0.24} />
        </mesh>
      ))}
    </group>
  );
}

function ProceduralTree({
  position, scale = 1, wood, foliage,
}: { position: [number, number, number]; scale?: number; wood: THREE.Texture; foliage: THREE.Texture }) {
  const quality = useSettings((state) => state.quality);
  const lodDistances = TREE_LOD_DISTANCES[quality];
  const lod = useMemo(() => {
    const root = new THREE.LOD();
    root.name = "procedural-tree-distance-lod";

    const trunkMaterial = new THREE.MeshStandardMaterial({ color: "#51402f", map: wood, roughness: 0.92, bumpMap: wood, bumpScale: 0.06 });
    const branchMaterial = new THREE.MeshStandardMaterial({ color: "#594431", map: wood, roughness: 0.9 });
    const canopyMaterial = new THREE.MeshStandardMaterial({ color: "#ffffff", map: foliage, roughness: 0.94, bumpMap: foliage, bumpScale: 0.025, flatShading: false });

    const near = new THREE.Group();
    const trunk = new THREE.Mesh(createOrganicTrunkGeometry(6.2, 0.34, 0.72, position[0] + position[2], 14, 10), trunkMaterial);
    trunk.position.set(0, 3.1, 0);
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    near.add(trunk);

    const branchGeometry = new THREE.CylinderGeometry(0.1, 0.3, 2.5, 8);
    const branches = new THREE.InstancedMesh(branchGeometry, branchMaterial, 2);
    const branchDummy = new THREE.Object3D();
    [-1, 1].forEach((side, index) => {
      branchDummy.position.set(side * 0.62, 1.05, 0);
      branchDummy.rotation.set(0, 0, side * -0.42);
      branchDummy.scale.set(1, 1, 1);
      branchDummy.updateMatrix();
      branches.setMatrixAt(index, branchDummy.matrix);
    });
    branches.castShadow = true;
    branches.instanceMatrix.needsUpdate = true;
    near.add(branches);

    const canopyGeometry = createOrganicCanopyGeometry(1, quality === "ULTRA" ? 3 : quality === "HIGH" ? 2 : 1, position[0] + position[2]);
    const canopy = new THREE.InstancedMesh(canopyGeometry, canopyMaterial, 4);
    const clusters: Array<[number, number, number, number, number, number]> = [
      [0, 6.7, 0, 4.3, 2.1, 3.7],
      [-2.1, 7.5, 0.5, 2.5, 1.55, 2.4],
      [2.0, 7.1, -0.4, 2.7, 1.7, 2.6],
      [0.2, 8.35, -0.5, 2.4, 1.5, 2.25],
    ];
    const canopyDummy = new THREE.Object3D();
    clusters.forEach(([x, y, z, sx, sy, sz], index) => {
      canopyDummy.position.set(x, y, z);
      canopyDummy.scale.set(sx, sy, sz);
      canopyDummy.updateMatrix();
      canopy.setMatrixAt(index, canopyDummy.matrix);
      canopy.setColorAt(index, new THREE.Color(index % 2 ? "#40583c" : "#526b45"));
    });
    canopy.castShadow = true;
    canopy.receiveShadow = true;
    canopy.instanceMatrix.needsUpdate = true;
    if (canopy.instanceColor) canopy.instanceColor.needsUpdate = true;
    near.add(canopy);

    const mid = new THREE.Group();
    const midTrunk = new THREE.Mesh(createOrganicTrunkGeometry(6.2, 0.32, 0.66, position[0] - position[2], 9, 4), trunkMaterial);
    midTrunk.position.y = 3.1;
    midTrunk.castShadow = true;
    mid.add(midTrunk);
    const midCanopy = new THREE.Mesh(createOrganicCanopyGeometry(1, 1, position[0] - position[2]), canopyMaterial);
    midCanopy.position.set(0, 7.1, 0);
    midCanopy.scale.set(4.5, 2.35, 4.0);
    midCanopy.castShadow = true;
    mid.add(midCanopy);

    const far = new THREE.Group();
    const farTrunk = new THREE.Mesh(createOrganicTrunkGeometry(5.8, 0.3, 0.58, position[0] * 0.3 + position[2], 7, 3), trunkMaterial);
    farTrunk.position.y = 2.9;
    far.add(farTrunk);
    const farCanopy = new THREE.Mesh(createOrganicCanopyGeometry(1, 0, position[0] * 0.2 + position[2]), canopyMaterial);
    farCanopy.position.set(0, 6.4, 0);
    farCanopy.scale.set(3.9, 2.0, 3.6);
    far.add(farCanopy);

    root.addLevel(near, 0, 0.08);
    root.addLevel(mid, lodDistances[0], 0.1);
    root.addLevel(far, lodDistances[1], 0.12);
    root.addLevel(new THREE.Group(), lodDistances[2], 0.05);
    root.autoUpdate = true;
    root.traverse((object) => {
      if ((object as THREE.Mesh).isMesh || (object as THREE.InstancedMesh).isInstancedMesh) {
        const mesh = object as THREE.Mesh;
        mesh.castShadow = mesh.castShadow || object === trunk || object === branches || object === canopy;
        mesh.receiveShadow = mesh.receiveShadow || object === trunk || object === canopy;
      }
    });
    return { root, materials: [trunkMaterial, branchMaterial, canopyMaterial] };
  }, [wood, foliage, lodDistances]);

  useEffect(() => () => {
    const geometries = new Set<THREE.BufferGeometry>();
    lod.root.traverse((object) => {
      if ((object as THREE.Mesh).isMesh || (object as THREE.InstancedMesh).isInstancedMesh) {
        const mesh = object as THREE.Mesh;
        if (mesh.geometry) geometries.add(mesh.geometry);
      }
    });
    geometries.forEach((geometry) => geometry.dispose());
    lod.materials.forEach((material) => material.dispose());
  }, [lod]);

  return (
    <group position={position} scale={scale}>
      <WindSway amplitude={0.018} stiffness={1.9} phase={position[0] * 0.17 + position[2] * 0.11}>
        <primitive object={lod.root} />
      </WindSway>
    </group>
  );
}

function GrassPatch({
  position, seed, width = 10, depth = 8, count = 220,
}: { position: [number, number, number]; seed: number; width?: number; depth?: number; count?: number }) {
  const quality = useSettings((state) => state.quality);
  const mesh = useRef<THREE.Mesh>(null);
  const weather = useWorldEnvironment((state) => state.snapshot?.weather ?? "clear");
  const weatherIntensity = useWorldEnvironment((state) => state.snapshot?.weatherIntensity ?? 0);
  const uniforms = useMemo(() => ({ uTime: { value: 0 }, uWind: { value: 0 } }), []);
  const worldPosition = useRef(new THREE.Vector3(...position));
  const density = resolveGrassDensity(quality);
  const visibleDistance = resolveGrassVisibleDistance(quality);
  const geometry = useMemo(
    () => createGrassPatchGeometry(width, depth, Math.max(24, Math.round(count * density)), seed),
    [width, depth, count, density, seed],
  );
  useEffect(() => () => geometry.dispose(), [geometry]);

  useFrame(({ camera, clock }) => {
    if (!mesh.current) return;
    mesh.current.visible = camera.position.distanceToSquared(worldPosition.current) <= visibleDistance * visibleDistance;
    uniforms.uTime.value = clock.elapsedTime;
    uniforms.uWind.value = Math.min(1, Number.isFinite(weatherIntensity) ? weatherIntensity : 0) * (weather === "clear" ? 0.45 : 1);
  });

  return (
    <mesh ref={mesh} geometry={geometry} position={position} frustumCulled>
      <meshStandardMaterial color="#ffffff" vertexColors side={THREE.DoubleSide} roughness={1} onBeforeCompile={(shader) => {
        shader.uniforms.uGrassTime = uniforms.uTime;
        shader.uniforms.uGrassWind = uniforms.uWind;
        shader.vertexShader = `uniform float uGrassTime; uniform float uGrassWind;\n${shader.vertexShader}`;
        shader.vertexShader = shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nfloat grassWeight = clamp(transformed.y * 2.0, 0.0, 1.0); transformed.x += sin(uGrassTime * 1.2 + position.x * 0.8 + position.z * 0.34) * uGrassWind * grassWeight * 0.16; transformed.z += cos(uGrassTime * 0.8 + position.x * 0.28) * uGrassWind * grassWeight * 0.12;");
      }} />
    </mesh>
  );
}

function ProceduralRockInstances({
  rocks, stone, foliage,
}: {
  rocks: Array<{ position: [number, number, number]; scale: [number, number, number] }>;
  stone: THREE.Texture;
  foliage: THREE.Texture;
}) {
  const batch = useMemo(() => {
    const rockGeometry = createOrganicRockGeometry(13, 2);
    const mossGeometry = new THREE.IcosahedronGeometry(1, 1);
    const rockMaterial = new THREE.MeshStandardMaterial({
      color: "#77776b", map: stone, roughness: 0.96, bumpMap: stone, bumpScale: 0.12, flatShading: true,
    });
    const mossMaterial = new THREE.MeshStandardMaterial({
      color: "#536b43", map: foliage, roughness: 1, bumpMap: foliage, bumpScale: 0.025,
    });
    const rockMesh = new THREE.InstancedMesh(rockGeometry, rockMaterial, rocks.length);
    const mossMesh = new THREE.InstancedMesh(mossGeometry, mossMaterial, rocks.length);
    const dummy = new THREE.Object3D();
    const localMossOffset = new THREE.Vector3(0.12, 0.78, 0.04);
    const scaledMossOffset = new THREE.Vector3();
    const rockRotation = new THREE.Euler();
    const rockPalette = ["#77776b", "#686b62", "#858174", "#62675f", "#8b887c"];

    rocks.forEach((rock, index) => {
      const [x, y, z] = rock.position;
      const [sx, sy, sz] = rock.scale;
      dummy.position.set(x, y, z);
      rockRotation.fromArray(resolveEnvironmentRockRotation(index));
      dummy.rotation.copy(rockRotation);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      rockMesh.setMatrixAt(index, dummy.matrix);
      rockMesh.setColorAt(index, new THREE.Color(rockPalette[index % rockPalette.length]!));

      scaledMossOffset.copy(localMossOffset).multiply(new THREE.Vector3(sx, sy, sz)).applyEuler(rockRotation);
      dummy.position.set(x + scaledMossOffset.x, y + scaledMossOffset.y, z + scaledMossOffset.z);
      dummy.scale.set(sx * 0.56, sy * 0.12, sz * 0.42);
      dummy.updateMatrix();
      mossMesh.setMatrixAt(index, dummy.matrix);
    });

    rockMesh.castShadow = true;
    rockMesh.receiveShadow = true;
    mossMesh.castShadow = true;
    mossMesh.receiveShadow = true;
    rockMesh.instanceMatrix.needsUpdate = true;
    if (rockMesh.instanceColor) rockMesh.instanceColor.needsUpdate = true;
    mossMesh.instanceMatrix.needsUpdate = true;
    rockMesh.computeBoundingSphere();
    mossMesh.computeBoundingSphere();

    return { rockMesh, mossMesh, rockGeometry, mossGeometry, rockMaterial, mossMaterial };
  }, [rocks, stone, foliage]);

  useEffect(() => () => {
    batch.rockGeometry.dispose();
    batch.mossGeometry.dispose();
    batch.rockMaterial.dispose();
    batch.mossMaterial.dispose();
  }, [batch]);

  return (
    <group name="instanced-procedural-rocks">
      <primitive object={batch.rockMesh} />
      <primitive object={batch.mossMesh} />
    </group>
  );
}

function DistantMountain({
  position, width, depth, height, seed,
}: { position: [number, number, number]; width: number; depth: number; height: number; seed: number }) {
  const quality = useSettings((state) => state.quality);
  const lod = useMemo(() => {
    const segments = resolveMountainSegments(quality);
    const distances = resolveMountainLodDistances(quality);
    const root = new THREE.LOD();
    const material = new THREE.MeshStandardMaterial({ color: "#52675e", roughness: 1, flatShading: true });
    const geometries = segments.map((detail) => createMountainGeometry(width, depth, height, seed, detail));
    // Match the highest-detail visual LOD. Lower LODs approximate this same normalized surface.
    const colliderGeometry = createMountainGeometry(width, depth, height, seed, resolveMountainColliderSegments());
    const colliderVertices = new Float32Array(colliderGeometry.attributes.position!.array);
    const colliderIndices = new Uint32Array(colliderGeometry.index?.array ?? []);
    geometries.forEach((geometry, index) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.castShadow = index === 0;
      mesh.receiveShadow = index === 0;
      root.addLevel(mesh, index === 0 ? 0 : distances[index - 1]!, 0.08);
    });
    root.addLevel(new THREE.Group(), distances[2], 0.05);
    root.name = `distant-mountain-lod:${seed}`;
    root.autoUpdate = true;
    return { root, geometries, colliderGeometry, colliderVertices, colliderIndices, material };
  }, [width, depth, height, seed, quality]);
  useEffect(() => () => {
    lod.geometries.forEach((geometry) => geometry.dispose());
    lod.colliderGeometry.dispose();
    lod.material.dispose();
  }, [lod]);
  return (
    <RigidBody type="fixed" colliders={false} position={position}>
      <TrimeshCollider args={[lod.colliderVertices, lod.colliderIndices]} />
      <primitive object={lod.root} />
    </RigidBody>
  );
}

/** Gameplay collider for the solid tree trunk; foliage remains non-blocking. */
function TreeTrunkCollider({ position, scale = 1 }: { position: [number, number, number]; scale?: number }) {
  return (
    <RigidBody type="fixed" colliders={false} position={position}>
      <CapsuleCollider args={[2.65 * scale, 0.42 * scale]} position={[0, 3.1 * scale, 0]} />
    </RigidBody>
  );
}

/** Keep the simplified collision volume aligned with the rotated visual rock instance. */
function resolveEnvironmentRockRotation(index: number): [number, number, number] {
  return [0.08 + index * 0.013, 0.35 + index * 0.71, -0.06 + index * 0.019];
}

/** Low-profile collision volume matching each authored rock's visible footprint. */
function EnvironmentRockCollider({ position, scale, index }: {
  position: [number, number, number];
  scale: [number, number, number];
  index: number;
}) {
  return (
    <RigidBody type="fixed" colliders={false} position={position} rotation={resolveEnvironmentRockRotation(index)}>
      <CuboidCollider args={[scale[0] * 0.68, scale[1] * 0.72, scale[2] * 0.68]} />
    </RigidBody>
  );
}

function TempleEnvironment({ maps, showTreesProcedural = true }: { maps: SurfaceMaps; showTreesProcedural?: boolean }) {
  const { trees, grassPatches, rocks, mountains } = TEMPLE_LAYOUT.environment;
  // Region asset readiness can re-render this environment several times as GLBs
  // stream in. Keep the derived rock placements stable so the instanced meshes,
  // geometry and materials are not rebuilt and disposed on every readiness update.
  const terrainRocks = useMemo(() => rocks.map((rock) => ({
    ...rock,
    position: [rock.position[0], rock.position[1] + resolveCinematicTerrainHeight(rock.position[0], rock.position[2]), rock.position[2]] as [number, number, number],
  })), [rocks]);

  return (
    <group name="procedural-temple-environment">
      {trees.map((tree, index) => {
        const position: [number, number, number] = [tree.position[0], resolveCinematicTerrainHeight(tree.position[0], tree.position[2]), tree.position[2]];
        return (
          <group key={index}>
            {showTreesProcedural && <ProceduralTree {...tree} position={position} wood={maps.wood} foliage={maps.foliage} />}
            <TreeTrunkCollider position={position} scale={tree.scale} />
          </group>
        );
      })}
      {terrainRocks.map((rock, index) => <EnvironmentRockCollider key={index} {...rock} index={index} />)}
      <ProceduralRockInstances rocks={terrainRocks} stone={maps.stone} foliage={maps.foliage} />
      {grassPatches.map((patch) => {
        const position: [number, number, number] = [patch.position[0], resolveCinematicTerrainHeight(patch.position[0], patch.position[2]), patch.position[2]];
        return <GrassPatch key={patch.seed} {...patch} position={position} />;
      })}
      {mountains.map((mountain) => {
        const position: [number, number, number] = [mountain.position[0], resolveCinematicTerrainHeight(mountain.position[0], mountain.position[2]) - 1.1, mountain.position[2]];
        return <DistantMountain key={mountain.seed} {...mountain} position={position} />;
      })}
    </group>
  );
}

/** Lightweight physics proxies keep streamed district GLBs walkable without trimesh-heavy collision. */
function DistrictArchitectureColliders() {
  const pavilions = [TEMPLE_LAYOUT.anchors.bellPavilion, TEMPLE_LAYOUT.anchors.drumPavilion];
  const residences = [
    {
      position: TEMPLE_LAYOUT.anchors.monkQuarters,
      halfWidth: 7.45, halfDepth: 4.95, wallHalfWidth: 6.725,
      wallHalfHeight: 1.824, wallY: 1.862, wallX: 6.8,
      backZ: -4.3, frontZ: 4.16, wallHalfDepth: 4.275, frontDoorHalfWidth: 1.45, frontDoorClearHeight: 2.4,
    },
    {
      position: TEMPLE_LAYOUT.anchors.sutraLibrary,
      halfWidth: 6.45, halfDepth: 4.75, wallHalfWidth: 5.725,
      wallHalfHeight: 2.16, wallY: 2.205, wallX: 5.8,
      backZ: -4.1, frontZ: 3.96, wallHalfDepth: 3.875, frontDoorHalfWidth: 1.35, frontDoorClearHeight: 2.4,
    },
  ];
  return (
    <group name="district-architecture-colliders">
      {pavilions.map((position, index) => (
        <RigidBody key={`pavilion-${index}`} type="fixed" colliders={false} position={position}>
          <CuboidCollider args={[4.35, 0.34, 4.15]} position={[0, 0.34, 0]} />
          {[-1, 1].flatMap((x) => [-1, 1].map((z) => (
            <CuboidCollider key={`${x}:${z}`} args={[0.22, 3.2, 0.22]} position={[x * 3.65, 3.55, z * 3.05]} />
          )))}
        </RigidBody>
      ))}
      {residences.map((building, index) => (
        <RigidBody key={`residence-${index}`} type="fixed" colliders={false} position={building.position}>
          <CuboidCollider
            args={[building.halfWidth, 0.36, (building.frontZ - building.backZ) / 2]}
            position={[0, 0.36, (building.frontZ + building.backZ) / 2]}
          />
          {/* Keep the doorway floor continuous, but do not place raised collision bars across the opening. */}
          <CuboidCollider args={[building.wallHalfWidth, building.wallHalfHeight, 0.12]} position={[0, building.wallY, building.backZ]} />
          {([-1, 1] as const).map((side) => {
            const segmentHalfWidth = (building.wallHalfWidth - building.frontDoorHalfWidth) / 2;
            return <CuboidCollider
              key={`front-${side}`}
              args={[segmentHalfWidth, building.wallHalfHeight, 0.12]}
              position={[side * (building.frontDoorHalfWidth + segmentHalfWidth), building.wallY, building.frontZ]}
            />;
          })}
          <CuboidCollider
            args={[building.frontDoorHalfWidth, Math.max(0.1, building.wallHalfHeight - building.frontDoorClearHeight / 2), 0.12]}
            position={[0, building.wallY + building.frontDoorClearHeight / 2, building.frontZ]}
          />
          <CuboidCollider args={[0.12, building.wallHalfHeight, building.wallHalfDepth]} position={[-building.wallX, building.wallY, 0]} />
          <CuboidCollider args={[0.12, building.wallHalfHeight, building.wallHalfDepth]} position={[building.wallX, building.wallY, 0]} />
        </RigidBody>
      ))}
      <RigidBody type="fixed" colliders={false} position={TEMPLE_LAYOUT.anchors.stonePagoda}>
        <CuboidCollider args={[4.0, 0.38, 4.0]} position={[0, 0.38, 0]} />
        <CuboidCollider args={[2.0, 4.5, 2.0]} position={[0, 4.85, 0]} />
      </RigidBody>
    </group>
  );
}

function CourtyardPath({ stone }: { stone: THREE.Texture }) {
  const snapshot = useWorldEnvironment((state) => state.snapshot);
  const wetness = useRef(0);
  const batch = useMemo(() => {
    const geometry = new THREE.BoxGeometry(1, 1, 1);
    const material = new THREE.MeshPhysicalMaterial({
      color: "#ffffff", map: stone, roughness: 0.95, metalness: 0, clearcoat: 0.03, clearcoatRoughness: 0.32, bumpMap: stone, bumpScale: 0.07,
    });
    const mesh = new THREE.InstancedMesh(geometry, material, 20);
    const dummy = new THREE.Object3D();

    for (let index = 0; index < 18; index += 1) {
      const z = 23 - index * 2.75;
      const offset = Math.sin(index * 1.7) * 0.22;
      dummy.position.set(offset, 0.035, z);
      dummy.rotation.set(0, Math.sin(index * 2.1) * 0.035, 0);
      dummy.scale.set(4.55 - (index % 3) * 0.12, 0.09, 2.45);
      dummy.updateMatrix();
      mesh.setMatrixAt(index, dummy.matrix);
      mesh.setColorAt(index, new THREE.Color(index % 2 ? "#898373" : "#777466"));
    }

    for (let index = 0; index < 2; index += 1) {
      dummy.position.set(index === 0 ? -2.7 : 2.7, 0.16, 0);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(0.22, 0.32, 47);
      dummy.updateMatrix();
      mesh.setMatrixAt(index + 18, dummy.matrix);
      mesh.setColorAt(index + 18, new THREE.Color("#716c5f"));
    }

    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    return { mesh, geometry, material };
  }, [stone]);

  useFrame((_, delta) => {
    const material = batch.mesh.material as THREE.MeshPhysicalMaterial;
    wetness.current = THREE.MathUtils.damp(wetness.current, resolveWetnessIntensity(snapshot?.weather, snapshot?.weatherIntensity ?? 0), 1.6, Math.min(delta, 0.1));
    const params = resolveWetSurfaceParameters(0.95, 0.03, "rain", wetness.current);
    material.roughness = params.roughness;
    material.clearcoat = params.clearcoat;
    material.clearcoatRoughness = params.clearcoatRoughness;
  });

  useEffect(() => () => {
    batch.geometry.dispose();
    batch.material.dispose();
  }, [batch]);

  return <primitive object={batch.mesh} />;
}

function BodhiTreeProceduralFallback() {
  const foliage = useRef<THREE.Group>(null);
  const moss = useWorldEnvironment((state) => state.snapshot?.weather === "fog" || state.snapshot?.weather === "rain");
  useFrame(({ clock }) => {
    if (foliage.current) foliage.current.rotation.z = Math.sin(clock.elapsedTime * 0.32) * 0.009;
  });
  return (
    <group position={TEMPLE_LAYOUT.anchors.bodhiTree} name="procedural-bodhi-tree-fallback">
      <mesh position={[0, 4.1, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.62, 0.95, 8.2, 14]} />
        <meshStandardMaterial color="#51351f" roughness={0.96} />
      </mesh>
      {Array.from({ length: 8 }, (_, index) => {
        const angle = (index / 8) * Math.PI * 2;
        return (
          <mesh
            key={index}
            position={[Math.cos(angle) * 0.95, 0.65, Math.sin(angle) * 0.95]}
            rotation={[Math.sin(angle) * 0.16, 0, -Math.cos(angle) * 0.16]}
            castShadow
          >
            <cylinderGeometry args={[0.12, 0.3, 1.6, 7]} />
            <meshStandardMaterial color="#694426" roughness={0.98} />
          </mesh>
        );
      })}
      <group ref={foliage}>
      {[
        [0, 8.0, 0, 3.7, 2.2, 3.2],
        [-2.1, 7.5, 0.7, 2.45, 1.8, 2.4],
        [2.0, 7.7, -0.65, 2.5, 1.85, 2.35],
        [0.25, 9.0, -0.15, 2.45, 1.75, 2.4],
      ].map(([x, y, z, sx, sy, sz], index) => (
        <mesh key={index} position={[x!, y!, z!]} scale={[sx!, sy!, sz!]} castShadow receiveShadow>
          <sphereGeometry args={[1, 12, 8]} />
          <meshStandardMaterial color={index % 2 ? "#496b42" : "#3f6040"} roughness={0.96} />
        </mesh>
      ))}
      {Array.from({ length: 18 }, (_, index) => {
        const angle = index * 2.399963;
        const radius = 1.8 + (index % 5) * 0.34;
        const x = Math.cos(angle) * radius;
        const z = Math.sin(angle) * radius;
        const y = 6.7 + (index % 4) * 0.42;
        return <mesh key={`leaf-${index}`} position={[x, y, z]} rotation={[0.2 + (index % 3) * 0.1, angle, 0.4]} scale={[0.36, 0.54, 0.07]} castShadow>
          <sphereGeometry args={[1, 8, 6]} />
          <meshStandardMaterial color={index % 3 === 0 ? "#527b49" : "#3f6840"} roughness={0.88} side={THREE.DoubleSide} />
        </mesh>;
      })}
      {moss && Array.from({ length: 10 }, (_, index) => <mesh key={`moss-${index}`} position={[Math.sin(index * 5.1) * 0.72, 1.1 + index * 0.58, Math.cos(index * 4.7) * 0.7]} rotation={[0.1, index * 0.7, 0.4]} scale={[0.32, 0.18, 0.16]}>
        <sphereGeometry args={[1, 7, 5]} />
        <meshStandardMaterial color="#637a46" roughness={1} />
      </mesh>)}
      </group>
    </group>
  );
}

export function TempleRegion({
  showTamQuanProcedural = true,
  showMainHallProcedural = true,
  showBodhiProcedural = true,
  showLotusProcedural = true,
  showTreesProcedural = true,
  robiniaTreeCenters = [],
}: {
  showTamQuanProcedural?: boolean;
  showMainHallProcedural?: boolean;
  showBodhiProcedural?: boolean;
  showLotusProcedural?: boolean;
  showTreesProcedural?: boolean;
  robiniaTreeCenters?: readonly [number, number][];
} = {}) {
  const maps = useSurfaceMaps();

  return (
    <group name="temple-complex-procedural-blockout-upgrade">
      <CinematicTerrain ground={maps.ground} groundNormal={maps.groundNormal} />

      <CourtyardPath stone={maps.stone} />
      <LotusPondWater position={[TEMPLE_LAYOUT.pond.center[0], TEMPLE_LAYOUT.pond.waterSurfaceY, TEMPLE_LAYOUT.pond.center[2]]} rotation={[-Math.PI / 2, 0, 0]} size={[TEMPLE_LAYOUT.pond.halfExtents[0] * 2, TEMPLE_LAYOUT.pond.halfExtents[1] * 2]} deepColor="#123d43" shallowColor="#579b91" />
      {showLotusProcedural && <LotusPondDetails />}
      <WaterWadingEffects />
      <Gate maps={maps} showProceduralVisuals={showTamQuanProcedural} />
      <MainHall maps={maps} showProceduralVisuals={showMainHallProcedural} />
      <TempleEnvironment maps={maps} showTreesProcedural={showTreesProcedural} />
      <DistrictArchitectureColliders />
      <CinematicForest excludedTreeCenters={showTreesProcedural ? [] : robiniaTreeCenters} />
      {showBodhiProcedural && <BodhiTreeProceduralFallback />}
      <AmbientWildlife />
      {/* Expanded lawn belts frame the stone paths without covering buildings or the lotus pond. */}
      <group name="expanded-courtyard-lawns">
        <GrassPatch position={[-34, 0.006, -4]} seed={101} width={22} depth={18} count={620} />
        <GrassPatch position={[34, 0.006, -4]} seed={102} width={22} depth={18} count={620} />
        <GrassPatch position={[-54, 0.006, -28]} seed={105} width={26} depth={24} count={720} />
        <GrassPatch position={[54, 0.006, -28]} seed={106} width={26} depth={24} count={720} />
      </group>
      <MountainRetreatWaterfall />
      <CinematicAtmosphere />
    </group>
  );
}
