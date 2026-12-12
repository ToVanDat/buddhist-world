import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { RigidBody, TrimeshCollider } from "@react-three/rapier";
import * as THREE from "three";
import { resolveWorldMinute, resolveCelestialDirections } from "../lighting/CelestialCycle";
import { useWorldEnvironment } from "../../stores/worldEnvironment";
import { useSettings } from "../../stores/settings";
import type { Quality } from "../rendering/quality";
import { WeatherReactiveMaterial } from "../lighting/WeatherReactiveMaterial";
import { useSmokeTexture } from "../particles/smokeTexture";
import {
  createCinematicTerrainGeometry,
  createOrganicCanopyGeometry,
  createOrganicTrunkGeometry,
  resolveCinematicTerrainHeight,
} from "./TempleProceduralGeometry";

const TERRAIN_SEGMENTS: Record<Quality, number> = {
  ULTRA: 112,
  HIGH: 88,
  MEDIUM: 64,
  LOW: 48,
  MOBILE: 36,
};

/** A rolling upland surface that stays level inside the temple courtyard. */
export function CinematicTerrain({ ground, groundNormal }: { ground: THREE.Texture; groundNormal: THREE.Texture }) {
  const quality = useSettings((state) => state.quality);
  const terrain = useMemo(() => {
    const visual = createCinematicTerrainGeometry(TERRAIN_SEGMENTS[quality]);
    const collision = createCinematicTerrainGeometry(48);
    const vertices = new Float32Array(collision.attributes.position!.array);
    const indices = new Uint32Array(collision.index!.array);
    return { visual, collision, vertices, indices };
  }, [quality]);

  useEffect(() => () => {
    terrain.visual.dispose();
    terrain.collision.dispose();
  }, [terrain]);

  return (
    <>
      <RigidBody type="fixed" colliders={false}>
        <TrimeshCollider args={[terrain.vertices, terrain.indices]} />
      </RigidBody>
      <mesh geometry={terrain.visual} receiveShadow name="cinematic-upland-terrain">
        <WeatherReactiveMaterial
          color="#ffffff"
          vertexColors
          baseRoughness={0.98}
          baseClearcoat={0.02}
          map={ground}
          roughnessMap={ground}
          bumpMap={ground}
          bumpScale={0.025}
          normalMap={groundNormal}
          normalScale={new THREE.Vector2(0.3, 0.3)}
        />
      </mesh>
    </>
  );
}

type ForestTree = { x: number; z: number; scale: number; yaw: number; pine: boolean; color: string };

const LEAF_PALETTE = ["#405a3e", "#496443", "#526b46", "#5b7048", "#3b5540"];
const PINE_PALETTE = ["#304d3e", "#365642", "#3b5c45"];

function forestCount(quality: Quality): number {
  return ({ ULTRA: 180, HIGH: 140, MEDIUM: 100, LOW: 64, MOBILE: 40 })[quality];
}

function createForestTrees(count: number, excludedTreeCenters: readonly [number, number][] = []): ForestTree[] {
  let seed = 80421;
  const random = () => {
    seed = (seed * 48271) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  const trees: ForestTree[] = [];
  let attempts = 0;
  while (trees.length < count && attempts < count * 18) {
    attempts += 1;
    const angle = random() * Math.PI * 2;
    const radius = 76 + random() * 40;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    const nearPond = Math.hypot(x + 18, z - 4) < 22;
    const nearWaterfall = Math.hypot(x + 24, z + 105) < 16;
    const templeApproach = Math.abs(x) < 12 && z > -70;
    const retreatPath = Math.abs(x) < 9 && z <= -70;
    const overlapsAuthoredTree = excludedTreeCenters.some(([treeX, treeZ]) => (x - treeX) ** 2 + (z - treeZ) ** 2 < 9 ** 2);
    if (nearPond || nearWaterfall || templeApproach || retreatPath || overlapsAuthoredTree) continue;
    const pine = random() < 0.32;
    const palette = pine ? PINE_PALETTE : LEAF_PALETTE;
    trees.push({
      x,
      z,
      scale: 0.76 + random() * 0.62,
      yaw: random() * Math.PI * 2,
      pine,
      color: palette[Math.floor(random() * palette.length)]!,
    });
  }
  return trees;
}

function createForestBatch(quality: Quality, excludedTreeCenters: readonly [number, number][] = []) {
  const trees = createForestTrees(forestCount(quality), excludedTreeCenters);
  const trunkGeometry = createOrganicTrunkGeometry(7, 0.17, 0.42, 119, 9, 6);
  const crownGeometry = createOrganicCanopyGeometry(1, 1, 73);
  const pineGeometry = new THREE.ConeGeometry(1, 1.35, 9, 3);
  const trunkMaterial = new THREE.MeshStandardMaterial({ color: "#73583b", roughness: 0.98 });
  const crownMaterial = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.98 });
  const pineMaterial = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.98 });
  const trunks = new THREE.InstancedMesh(trunkGeometry, trunkMaterial, trees.length);
  const crowns = new THREE.InstancedMesh(crownGeometry, crownMaterial, trees.length * 4);
  const pines = new THREE.InstancedMesh(pineGeometry, pineMaterial, trees.length * 3);
  const dummy = new THREE.Object3D();
  let crownIndex = 0;
  let pineIndex = 0;
  const crownClusters: Array<[number, number, number, number, number, number]> = [
    [0, 6.7, 0, 3.0, 1.85, 2.8],
    [-1.4, 6.1, 0.5, 2.0, 1.5, 2.0],
    [1.45, 6.3, -0.45, 2.1, 1.55, 2.1],
    [0.15, 7.8, -0.2, 2.1, 1.55, 2.0],
  ];

  trees.forEach((tree, treeIndex) => {
    const terrainY = resolveCinematicTerrainHeight(tree.x, tree.z);
    dummy.position.set(tree.x, terrainY + 3.5 * tree.scale, tree.z);
    dummy.rotation.set(0, tree.yaw, 0);
    dummy.scale.setScalar(tree.scale);
    dummy.updateMatrix();
    trunks.setMatrixAt(treeIndex, dummy.matrix);
    trunks.setColorAt(treeIndex, new THREE.Color(tree.pine ? "#66543c" : "#755a3c"));

    if (tree.pine) {
      for (let tier = 0; tier < 3; tier += 1) {
        const radius = [2.1, 1.55, 1.05][tier]! * tree.scale;
        dummy.position.set(tree.x, terrainY + (4.9 + tier * 1.15) * tree.scale, tree.z);
        dummy.rotation.set(0, tree.yaw + tier * 0.22, 0);
        dummy.scale.set(radius, 3.5 * tree.scale, radius);
        dummy.updateMatrix();
        pines.setMatrixAt(pineIndex, dummy.matrix);
        pines.setColorAt(pineIndex, new THREE.Color(PINE_PALETTE[(treeIndex + tier) % PINE_PALETTE.length]!));
        pineIndex += 1;
      }
    } else {
      crownClusters.forEach(([x, y, z, sx, sy, sz], clusterIndex) => {
        dummy.position.set(
          tree.x + (Math.cos(tree.yaw) * x - Math.sin(tree.yaw) * z) * tree.scale,
          terrainY + y * tree.scale,
          tree.z + (Math.sin(tree.yaw) * x + Math.cos(tree.yaw) * z) * tree.scale,
        );
        dummy.rotation.set(0, tree.yaw, 0);
        dummy.scale.set(sx * tree.scale, sy * tree.scale, sz * tree.scale);
        dummy.updateMatrix();
        crowns.setMatrixAt(crownIndex, dummy.matrix);
        crowns.setColorAt(crownIndex, new THREE.Color(clusterIndex === 0 ? tree.color : LEAF_PALETTE[(treeIndex + clusterIndex) % LEAF_PALETTE.length]!));
        crownIndex += 1;
      });
    }
  });

  trunks.count = trees.length;
  crowns.count = crownIndex;
  pines.count = pineIndex;
  for (const mesh of [trunks, crowns, pines]) {
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.computeBoundingBox();
    mesh.computeBoundingSphere();
  }
  return { trees, trunks, crowns, pines, trunkGeometry, crownGeometry, pineGeometry, trunkMaterial, crownMaterial, pineMaterial };
}

/** Batched broadleaf and pine forest on the upland slopes beyond the courtyard. */
export function CinematicForest({ excludedTreeCenters = [] }: { excludedTreeCenters?: readonly [number, number][] }) {
  const quality = useSettings((state) => state.quality);
  const forest = useMemo(() => createForestBatch(quality, excludedTreeCenters), [quality, excludedTreeCenters]);
  useEffect(() => () => {
    forest.trunkGeometry.dispose();
    forest.crownGeometry.dispose();
    forest.pineGeometry.dispose();
    forest.trunkMaterial.dispose();
    forest.crownMaterial.dispose();
    forest.pineMaterial.dispose();
  }, [forest]);
  return (
    <group name="upland-broadleaf-and-pine-forest">
      <primitive object={forest.trunks} />
      <primitive object={forest.crowns} />
      <primitive object={forest.pines} />
    </group>
  );
}

type DeerGeometry = {
  sphere: THREE.SphereGeometry;
  leg: THREE.CylinderGeometry;
  hoof: THREE.CylinderGeometry;
  antler: THREE.CylinderGeometry;
};
type DeerMaterials = {
  coat: THREE.MeshStandardMaterial;
  cream: THREE.MeshStandardMaterial;
  dark: THREE.MeshStandardMaterial;
  hoof: THREE.MeshStandardMaterial;
  eye: THREE.MeshStandardMaterial;
  antler: THREE.MeshStandardMaterial;
};
type MuntjacPlacement = { id: string; x: number; z: number; scale: number; yaw: number; phase: number };

function Muntjac({ animal, geometry, materials }: { animal: MuntjacPlacement; geometry: DeerGeometry; materials: DeerMaterials }) {
  const root = useRef<THREE.Group>(null);
  const head = useRef<THREE.Group>(null);
  const legs = useRef<Array<THREE.Group | null>>([]);
  const gaitOffsets = [0, Math.PI, Math.PI, 0];

  useFrame(({ clock }) => {
    if (!root.current) return;
    const time = clock.elapsedTime + animal.phase;
    const x = animal.x + Math.sin(time * 0.11) * 0.44;
    const z = animal.z + Math.cos(time * 0.09) * 0.38;
    root.current.position.set(x, resolveCinematicTerrainHeight(x, z), z);
    root.current.rotation.y = animal.yaw + Math.sin(time * 0.13) * 0.08;
    if (head.current) head.current.rotation.x = 0.04 + Math.sin(time * 0.58) * 0.13;
    legs.current.forEach((leg, index) => {
      if (leg) leg.rotation.x = Math.sin(time * 0.72 + gaitOffsets[index]!) * 0.035;
    });
  });

  const legPositions: Array<[number, number, number]> = [
    [-0.22, 0.37, 0.43], [0.22, 0.37, 0.43], [-0.22, 0.37, -0.42], [0.22, 0.37, -0.42],
  ];
  return (
    <group ref={root} name={animal.id} scale={animal.scale}>
      <mesh geometry={geometry.sphere} material={materials.coat} position={[0, 0.86, 0]} scale={[0.4, 0.31, 0.68]} castShadow />
      <mesh geometry={geometry.sphere} material={materials.cream} position={[0, 0.65, 0.04]} scale={[0.3, 0.12, 0.48]} />
      <mesh geometry={geometry.sphere} material={materials.coat} position={[0, 1.11, 0.5]} rotation={[0.38, 0, 0]} scale={[0.18, 0.34, 0.22]} castShadow />
      <group ref={head} position={[0, 1.39, 0.67]}>
        <mesh geometry={geometry.sphere} material={materials.coat} position={[0, 0.1, 0.1]} scale={[0.2, 0.18, 0.26]} castShadow />
        <mesh geometry={geometry.sphere} material={materials.dark} position={[0, 0.03, 0.3]} scale={[0.12, 0.095, 0.16]} />
        {[-1, 1].map((side) => (
          <group key={side}>
            <mesh geometry={geometry.sphere} material={materials.coat} position={[side * 0.22, 0.2, -0.04]} rotation={[0.08, 0, side * -0.28]} scale={[0.09, 0.045, 0.2]} />
            <mesh geometry={geometry.sphere} material={materials.eye} position={[side * 0.17, 0.14, 0.25]} scale={[0.028, 0.028, 0.028]} />
            <mesh geometry={geometry.antler} material={materials.antler} position={[side * 0.08, 0.29, -0.02]} rotation={[0.1, 0, side * -0.12]} />
          </group>
        ))}
      </group>
      {legPositions.map((position, index) => (
        <group
          key={index}
          ref={(value) => { legs.current[index] = value; }}
          position={position}
        >
          <mesh geometry={geometry.leg} material={materials.coat} position={[0, -0.16, 0]} castShadow />
          <mesh geometry={geometry.hoof} material={materials.hoof} position={[0, -0.38, 0.025]} />
        </group>
      ))}
    </group>
  );
}

type BirdMaterials = {
  body: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  head: THREE.MeshStandardMaterial;
  beak: THREE.MeshStandardMaterial;
  wing: THREE.MeshStandardMaterial;
};

function Songbird({ index, body, wing, materials }: { index: number; body: THREE.SphereGeometry; wing: THREE.BufferGeometry; materials: BirdMaterials }) {
  const root = useRef<THREE.Group>(null);
  const leftWing = useRef<THREE.Group>(null);
  const rightWing = useRef<THREE.Group>(null);
  const phase = index * 2.17;
  useFrame(({ clock }) => {
    const time = clock.elapsedTime;
    const angle = time * 0.12 + phase;
    const x = Math.sin(angle) * 53;
    const z = -36 + Math.cos(angle) * 45;
    const dx = Math.cos(angle) * 53 * 0.12;
    const dz = -Math.sin(angle) * 45 * 0.12;
    if (root.current) {
      root.current.position.set(x, 24 + Math.sin(angle * 2 + phase) * 2.8, z);
      root.current.rotation.y = Math.atan2(dx, dz);
      root.current.rotation.z = Math.sin(angle * 1.8) * 0.035;
    }
    const flap = Math.sin(time * 8.2 + phase) * 0.54;
    if (leftWing.current) leftWing.current.rotation.z = flap;
    if (rightWing.current) rightWing.current.rotation.z = -flap;
  });

  return (
    <group ref={root} name={`upland-songbird-${index}`} scale={0.78 + (index % 3) * 0.11}>
      <mesh geometry={body} material={materials.body[index % 2]!} position={[0, 0, 0]} scale={[0.13, 0.11, 0.24]} castShadow />
      <mesh geometry={body} material={materials.head} position={[0, 0.025, 0.19]} scale={[0.085, 0.082, 0.1]} />
      <mesh material={materials.beak} position={[0, 0.018, 0.29]} rotation={[Math.PI / 2, 0, 0]}>
        <coneGeometry args={[0.035, 0.14, 5]} />
      </mesh>
      <group ref={leftWing} position={[-0.08, 0, 0]} scale={[-1, 1, 1]}>
        <mesh geometry={wing} material={materials.wing} />
      </group>
      <group ref={rightWing} position={[0.08, 0, 0]}>
        <mesh geometry={wing} material={materials.wing} />
      </group>
    </group>
  );
}

/** Small, distant muntjac and a gliding songbird flock add quiet wildlife motion. */
export function AmbientWildlife() {
  const quality = useSettings((state) => state.quality);
  const deerGeometry = useMemo<DeerGeometry>(() => ({
    sphere: new THREE.SphereGeometry(1, 14, 10),
    leg: new THREE.CylinderGeometry(0.055, 0.07, 0.42, 7, 1),
    hoof: new THREE.CylinderGeometry(0.075, 0.095, 0.12, 6, 1),
    antler: new THREE.CylinderGeometry(0.018, 0.031, 0.22, 5, 1),
  }), []);
  const deerMaterials = useMemo<DeerMaterials>(() => ({
    coat: new THREE.MeshStandardMaterial({ color: "#916345", roughness: 0.96 }),
    cream: new THREE.MeshStandardMaterial({ color: "#d4c1a3", roughness: 0.98 }),
    dark: new THREE.MeshStandardMaterial({ color: "#4c3d32", roughness: 0.94 }),
    hoof: new THREE.MeshStandardMaterial({ color: "#302b25", roughness: 0.94 }),
    eye: new THREE.MeshStandardMaterial({ color: "#171513", roughness: 0.28 }),
    antler: new THREE.MeshStandardMaterial({ color: "#64503d", roughness: 0.98 }),
  }), []);
  const birdBody = useMemo(() => new THREE.SphereGeometry(1, 10, 8), []);
  const birdMaterials = useMemo<BirdMaterials>(() => ({
    body: [
      new THREE.MeshStandardMaterial({ color: "#35423b", roughness: 0.94 }),
      new THREE.MeshStandardMaterial({ color: "#55463a", roughness: 0.94 }),
    ],
    head: new THREE.MeshStandardMaterial({ color: "#343c36", roughness: 0.94 }),
    beak: new THREE.MeshStandardMaterial({ color: "#b78a55", roughness: 0.85 }),
    wing: new THREE.MeshStandardMaterial({ color: "#364139", side: THREE.DoubleSide, roughness: 0.96 }),
  }), []);
  const birdWing = useMemo(() => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute([
      0, 0, 0,
      0.68, 0.035, -0.04,
      0.47, -0.035, -0.25,
      0.13, -0.06, -0.18,
    ], 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    geometry.computeVertexNormals();
    return geometry;
  }, []);
  useEffect(() => () => {
    Object.values(deerGeometry).forEach((geometry) => geometry.dispose());
    Object.values(deerMaterials).forEach((material) => material.dispose());
    birdMaterials.body.forEach((material) => material.dispose());
    birdMaterials.head.dispose();
    birdMaterials.beak.dispose();
    birdMaterials.wing.dispose();
    birdBody.dispose();
    birdWing.dispose();
  }, [deerGeometry, deerMaterials, birdBody, birdWing, birdMaterials]);

  const deerCount = quality === "ULTRA" ? 3 : quality === "LOW" || quality === "MOBILE" ? 1 : 2;
  const birdCount = quality === "ULTRA" ? 5 : quality === "LOW" || quality === "MOBILE" ? 2 : 4;
  const deer: MuntjacPlacement[] = [
    { id: "upland-muntjac-west", x: -49, z: -55, scale: 0.54, yaw: 0.6, phase: 1.2 },
    { id: "upland-muntjac-east", x: 54, z: -63, scale: 0.58, yaw: -0.9, phase: 3.8 },
    { id: "upland-muntjac-south", x: 52, z: 49, scale: 0.51, yaw: 2.4, phase: 6.1 },
  ];
  return (
    <group name="mountain-retreat-wildlife">
      {deer.slice(0, deerCount).map((animal) => (
        <Muntjac key={animal.id} animal={animal} geometry={deerGeometry} materials={deerMaterials} />
      ))}
      {Array.from({ length: birdCount }, (_, index) => <Songbird key={index} index={index} body={birdBody} wing={birdWing} materials={birdMaterials} />)}
    </group>
  );
}

const mistVertexShader = [
  "uniform float uTime; uniform float uOpacity;",
  "attribute float aSize; attribute float aPhase; varying float vAlpha;",
  "void main() {",
  "  vec3 p = position; float phase = aPhase + uTime * 0.11;",
  "  p.x += sin(phase) * 1.9; p.y += sin(phase * 0.73) * 0.65; p.z += cos(phase * 0.81) * 1.45;",
  "  vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;",
  "  gl_PointSize = clamp(aSize * (64.0 / max(1.0, -mv.z)), 1.4, 26.0);",
  "  vAlpha = uOpacity * (0.52 + 0.48 * sin(phase + aPhase));",
  "}",
].join("\n");

const mistFragmentShader = [
  "uniform vec3 uColor; uniform sampler2D uSmokeMap; varying float vAlpha;",
  "void main() {",
  "  vec4 smoke = texture2D(uSmokeMap, gl_PointCoord);",
  "  gl_FragColor = vec4(uColor * smoke.rgb, smoke.a * vAlpha);",
  "  #include <tonemapping_fragment>",
  "  #include <colorspace_fragment>",
  "}",
].join("\n");

const fireflyVertexShader = [
  "uniform float uTime; uniform float uGlow;",
  "attribute float aSize; attribute float aPhase; varying float vAlpha;",
  "void main() {",
  "  vec3 p = position; float phase = aPhase + uTime * 0.55;",
  "  p.x += sin(phase) * 0.28; p.y += sin(phase * 1.4) * 0.42; p.z += cos(phase * 0.8) * 0.24;",
  "  vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;",
  "  gl_PointSize = clamp(aSize * (30.0 / max(1.0, -mv.z)), 1.2, 8.0);",
  "  float pulse = pow(max(0.0, sin(phase * 1.7)), 3.0); vAlpha = uGlow * (0.12 + pulse * 0.88);",
  "}",
].join("\n");

const fireflyFragmentShader = [
  "varying float vAlpha;",
  "void main() {",
  "  float d = length(gl_PointCoord - 0.5); float soft = 1.0 - smoothstep(0.04, 0.5, d);",
  "  gl_FragColor = vec4(1.0, 0.79, 0.39, soft * vAlpha);",
  "  #include <tonemapping_fragment>",
  "  #include <colorspace_fragment>",
  "}",
].join("\n");

function createAtmosphereGeometry(count: number, fireflies: boolean): THREE.BufferGeometry {
  let seed = fireflies ? 7783 : 1471;
  const random = () => {
    seed = (seed * 48271) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  const positions = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const phases = new Float32Array(count);
  for (let index = 0; index < count; index += 1) {
    const angle = random() * Math.PI * 2;
    const radius = fireflies ? 48 + random() * 55 : 76 + random() * 44;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    positions[index * 3] = x;
    positions[index * 3 + 1] = resolveCinematicTerrainHeight(x, z) + (fireflies ? 1.1 + random() * 5.2 : 2.5 + random() * 5.0);
    positions[index * 3 + 2] = z;
    sizes[index] = fireflies ? 4 + random() * 5 : 10 + random() * 15;
    phases[index] = random() * Math.PI * 2;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute("aPhase", new THREE.BufferAttribute(phases, 1));
  geometry.computeBoundingSphere();
  return geometry;
}

function MountainHaze() {
  const quality = useSettings((state) => state.quality);
  const snapshot = useWorldEnvironment((state) => state.snapshot);
  const geometry = useMemo(() => {
    const count = ({ ULTRA: 180, HIGH: 136, MEDIUM: 96, LOW: 58, MOBILE: 38 })[quality];
    return createAtmosphereGeometry(count, false);
  }, [quality]);
  const smokeTexture = useSmokeTexture();
  const material = useMemo(() => {
    const shader = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0.08 },
        uColor: { value: new THREE.Color("#d1d9d4") },
      uSmokeMap: { value: smokeTexture },
      },
      vertexShader: mistVertexShader,
      fragmentShader: mistFragmentShader,
      transparent: true,
      depthWrite: false,
    });
    return shader;
  }, [smokeTexture]);
  useEffect(() => () => { geometry.dispose(); material.dispose(); }, [geometry, material]);
  useFrame(({ clock }) => {
    material.uniforms.uTime!.value = clock.elapsedTime;
    const weather = snapshot?.weather ?? "clear";
    const intensity = THREE.MathUtils.clamp(snapshot?.weatherIntensity ?? 0, 0, 1);
    const opacity = weather === "fog" ? 0.09 + intensity * 0.14 : weather === "cloudy" ? 0.105 : weather === "rain" ? 0.09 : 0.07;
    material.uniforms.uOpacity!.value = opacity;
  });
  return <points name="upland-atmospheric-haze" geometry={geometry} material={material} frustumCulled={false} renderOrder={2} />;
}

function FireflyField() {
  const quality = useSettings((state) => state.quality);
  const snapshot = useWorldEnvironment((state) => state.snapshot);
  const receivedAt = useWorldEnvironment((state) => state.receivedAt);
  const geometry = useMemo(() => {
    const count = ({ ULTRA: 110, HIGH: 84, MEDIUM: 56, LOW: 34, MOBILE: 22 })[quality];
    return createAtmosphereGeometry(count, true);
  }, [quality]);
  const material = useMemo(() => new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uGlow: { value: 0 } },
    vertexShader: fireflyVertexShader,
    fragmentShader: fireflyFragmentShader,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  }), []);
  useEffect(() => () => { geometry.dispose(); material.dispose(); }, [geometry, material]);
  useFrame(({ clock }, delta) => {
    const minute = resolveWorldMinute(snapshot, receivedAt);
    const night = resolveCelestialDirections(minute).night;
    const glow = THREE.MathUtils.smoothstep(night, 0.22, 0.72);
    material.uniforms.uTime!.value = clock.elapsedTime;
    material.uniforms.uGlow!.value = THREE.MathUtils.damp(material.uniforms.uGlow!.value as number, glow * 0.72, 1.4, Math.min(delta, 0.1));
  });
  return <points name="upland-night-fireflies" geometry={geometry} material={material} frustumCulled={false} renderOrder={3} />;
}

const volumetricCloudVertex = `
  varying vec3 vWorldPosition;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorldPosition = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const volumetricCloudFragment = (steps: number) => `
  precision highp float;
  varying vec3 vWorldPosition;
  uniform vec3 uCamera;
  uniform vec3 uSunDirection;
  uniform vec3 uMoonDirection;
  uniform float uTime;
  uniform float uCoverage;
  uniform float uNight;
  float hash(vec3 p) { p = fract(p * 0.3183099 + vec3(0.1)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float noise(vec3 p) {
    vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y), mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  float density(vec3 p) {
    vec3 drift = vec3(uTime * 0.014, uTime * 0.003, -uTime * 0.009);
    vec3 q = p * vec3(0.052, 0.105, 0.052) + drift;
    float base = noise(q) * 0.58 + noise(q * 2.03 + 4.2) * 0.29 + noise(q * 4.17 - 2.7) * 0.13;
    float vertical = smoothstep(0.0, 0.17, p.y) * (1.0 - smoothstep(0.58, 0.88, p.y));
    float horizontal = smoothstep(0.10, 0.5, p.x) * (1.0 - smoothstep(0.5, 0.90, p.x)) * smoothstep(0.10, 0.5, p.z) * (1.0 - smoothstep(0.5, 0.90, p.z));
    return max(0.0, (base - (0.69 - uCoverage * 0.23)) * 2.6) * vertical * horizontal;
  }
  void main() {
    vec3 ray = normalize(vWorldPosition - uCamera);
    if (abs(ray.y) < 0.0001) discard;
    float t0 = (92.0 - uCamera.y) / ray.y;
    float t1 = (112.0 - uCamera.y) / ray.y;
    float start = max(0.0, min(t0, t1));
    float finish = max(t0, t1);
    if (finish <= start || start > 330.0) discard;
    float stepSize = (finish - start) / ${steps}.0;
    float transmittance = 1.0;
    vec3 light = vec3(0.0);
    for (int i = 0; i < ${steps}; i++) {
      float t = start + (float(i) + 0.5) * stepSize;
      vec3 p = uCamera + ray * t;
      vec3 local = vec3(p.x / 420.0 + 0.5, (p.y - 92.0) / 20.0, p.z / 420.0 + 0.5);
      float d = density(local);
      float alpha = 1.0 - exp(-d * stepSize * 0.018);
      float sunLight = 0.68 + 0.32 * max(dot(normalize(uSunDirection), vec3(0.2, 0.92, 0.28)), 0.0);
      float moonLight = 0.22 + 0.28 * max(dot(normalize(uMoonDirection), vec3(0.2, 0.92, 0.28)), 0.0);
      vec3 cloudColor = mix(vec3(0.22, 0.28, 0.40) * moonLight, vec3(0.88, 0.86, 0.80) * sunLight, 1.0 - uNight);
      float powder = noise(local * 8.0 + vec3(0.0, uTime * 0.002, 0.0));
      cloudColor *= 0.88 + powder * 0.16;
      light += transmittance * alpha * cloudColor;
      transmittance *= 1.0 - alpha;
      if (transmittance < 0.035) break;
    }
    float opacity = 1.0 - transmittance;
    if (opacity < 0.008) discard;
    gl_FragColor = vec4(light / max(opacity, 0.001), opacity * 0.82);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function VolumetricCloudLayer() {
  const mesh = useRef<THREE.Mesh>(null);
  const material = useRef<THREE.ShaderMaterial>(null);
  const snapshot = useWorldEnvironment((state) => state.snapshot);
  const receivedAt = useWorldEnvironment((state) => state.receivedAt);
  const quality = useSettings((state) => state.quality);
  const marchSteps = quality === "LOW" || quality === "MOBILE" ? 12 : 24;
  useFrame(({ camera, clock }) => {
    if (!material.current || !mesh.current) return;
    const time = resolveWorldMinute(snapshot, receivedAt);
    const celestial = resolveCelestialDirections(time);
    const weather = snapshot?.weather ?? "clear";
    const intensity = THREE.MathUtils.clamp(snapshot?.weatherIntensity ?? 0, 0, 1);
    const coverage = weather === "cloudy" ? 0.86 : weather === "rain" ? 0.96 : weather === "fog" ? 0.28 : 0.34;
    material.current.uniforms.uCamera!.value.copy(camera.position);
    material.current.uniforms.uSunDirection!.value.set(...celestial.sun);
    material.current.uniforms.uMoonDirection!.value.set(...celestial.moon);
    material.current.uniforms.uNight!.value = celestial.night;
    material.current.uniforms.uTime!.value = clock.elapsedTime + time * 0.00001;
    material.current.uniforms.uCoverage!.value = THREE.MathUtils.clamp(coverage + intensity * 0.12, 0.08, 1);
    mesh.current.position.copy(camera.position);
    mesh.current.position.y = 102;
  });
  const uniforms = useMemo(() => ({
    uCamera: { value: new THREE.Vector3() },
    uSunDirection: { value: new THREE.Vector3(0, 1, 0) },
    uMoonDirection: { value: new THREE.Vector3(0, -1, 0) },
    uTime: { value: 0 },
    uCoverage: { value: 0.34 },
    uNight: { value: 0 },
  }), []);
  return (
    <mesh ref={mesh} name="volumetric-cloud-raymarch" frustumCulled={false} renderOrder={1} userData={{ marchSteps }}>
      <planeGeometry args={[460, 460, 1, 1]} />
      <shaderMaterial ref={material} uniforms={uniforms} vertexShader={volumetricCloudVertex} fragmentShader={volumetricCloudFragment(marchSteps)} transparent depthWrite={false} side={THREE.DoubleSide} toneMapped />
    </mesh>
  );
}

/** Atmospheric ridge haze and fireflies complement the weather and waterfall VFX. */
export function CinematicAtmosphere() {
  return (
    <group name="cinematic-atmospheric-vfx">
      <VolumetricCloudLayer />
      <MountainHaze />
      <FireflyField />
    </group>
  );
}
