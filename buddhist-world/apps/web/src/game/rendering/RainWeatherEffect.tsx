import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { useSettings } from "../../stores/settings";
import { useGame } from "../../stores/game";
import { useWorldEnvironment } from "../../stores/worldEnvironment";
import { resolveWeatherWind } from "../lighting/WeatherLighting";
import type { Quality } from "./quality";

export function resolveRainIntensity(weather: string | undefined, intensity: number): number {
  return weather === "rain" && Number.isFinite(intensity) ? THREE.MathUtils.clamp(intensity, 0, 1) : 0;
}

export function getRainParticleBudget(quality: Quality): number {
  return ({ ULTRA: 900, HIGH: 600, MEDIUM: 300, LOW: 100, MOBILE: 80 })[quality];
}

export function resolveRainCeiling(roofHitY: number | null, groundHitY: number | null, playerY: number, maxHeight = 18): number {
  const roof = roofHitY !== null && roofHitY > playerY + 1.8 ? roofHitY - playerY - 0.18 : maxHeight;
  const ground = groundHitY !== null ? groundHitY - playerY - 0.1 : maxHeight;
  return Math.max(0, Math.min(maxHeight, roof, ground));
}

const PROBES = [[-12, -12], [0, -12], [12, -12], [-12, 0], [0, 0], [12, 0], [-12, 12], [0, 12], [12, 12]] as const;

/** Camera/player-local precipitation, ray-probed against nearby scene geometry to respect roofs and terrain. */
export function RainWeatherEffect() {
  const quality = useSettings((state) => state.quality);
  const snapshot = useWorldEnvironment((state) => state.snapshot);
  const { scene } = useThree();
  const group = useRef<THREE.Group>(null);
  const rainMesh = useRef<THREE.InstancedMesh>(null);
  const splashMesh = useRef<THREE.InstancedMesh>(null);
  const intensity = useRef(0);
  const probeElapsed = useRef(0);
  const probes = useRef(PROBES.map(() => ({ ceiling: 18, groundY: 0, sheltered: false })));
  const blockers = useRef<THREE.Object3D[]>([]);
  // Reuse broad-phase bounds and ray-hit storage to avoid periodic allocation/GC spikes.
  const blockerBounds = useMemo(() => new THREE.Box3(), []);
  const rayHits = useRef<THREE.Intersection[]>([]);
  const raycaster = useMemo(() => new THREE.Raycaster(), []);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const random = (index: number, salt: number) => { const v = Math.sin((index + 1) * 127.1 + salt * 311.7) * 43758.5453; return v - Math.floor(v); };
  const drops = useRef(Array.from({ length: getRainParticleBudget(quality) }, (_, i) => ({
    x: (random(i, 1) - 0.5) * 36,
    y: random(i, 2) * 18,
    z: (random(i, 3) - 0.5) * 36,
    speed: 13 + random(i, 4) * 6,
  })));
  const splashes = useRef(Array.from({ length: 28 }, (_, i) => ({
    x: (random(i, 5) - 0.5) * 20,
    z: (random(i, 6) - 0.5) * 20,
    age: (i % 7) * 0.06,
  })));
  const dropGeometry = useMemo(() => new THREE.CapsuleGeometry(0.012, 0.18, 2, 4), []);
  const dropMaterial = useMemo(() => new THREE.MeshBasicMaterial({ color: "#d7e9f5", transparent: true, opacity: 0.4, depthWrite: false }), []);
  const splashGeometry = useMemo(() => new THREE.RingGeometry(0.025, 0.1, 8), []);
  const splashMaterial = useMemo(() => new THREE.MeshBasicMaterial({ color: "#b6d9e8", transparent: true, opacity: 0.36, side: THREE.DoubleSide, depthWrite: false }), []);
  const puddleMaterial = useMemo(() => new THREE.MeshPhysicalMaterial({ color: "#536d72", roughness: 0.18, metalness: 0.12, clearcoat: 0.86, clearcoatRoughness: 0.07, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }), []);
  const splashColor = useMemo(() => new THREE.Color(), []);

  useEffect(() => () => {
    dropGeometry.dispose(); dropMaterial.dispose(); splashGeometry.dispose(); splashMaterial.dispose(); puddleMaterial.dispose();
  }, [dropGeometry, dropMaterial, splashGeometry, splashMaterial, puddleMaterial]);

  useFrame(({ clock }, delta) => {
    const root = group.current;
    if (!root) return;
    const dt = Math.min(delta, 0.05);
    const target = resolveRainIntensity(snapshot?.weather, snapshot?.weatherIntensity ?? 0);
    intensity.current = THREE.MathUtils.damp(intensity.current, target, 1.8, Math.min(delta, 0.1));
    const amount = intensity.current;
    if (amount <= 0.01) {
      root.visible = false;
      puddleMaterial.opacity = 0;
      if (rainMesh.current) rainMesh.current.count = 0;
      if (splashMesh.current) splashMesh.current.count = 0;
      return;
    }
    root.visible = true;
    const player = useGame.getState().playerPosition ?? [0, 0, 0];
    root.position.set(player[0], player[1], player[2]);
    puddleMaterial.opacity = amount * 0.22;

    probeElapsed.current -= dt;
    if (probeElapsed.current <= 0) {
      probeElapsed.current = 0.24;
      blockers.current.length = 0;
      scene.traverse((object) => {
        if (!(object instanceof THREE.Mesh) || !object.visible || object === rainMesh.current || object === splashMesh.current) return;
        object.updateWorldMatrix(true, false);
        const box = blockerBounds.setFromObject(object);
        if (box.max.x < player[0] - 18 || box.min.x > player[0] + 18 || box.max.z < player[2] - 18 || box.min.z > player[2] + 18 || box.max.y < player[1] - 1 || box.min.y > player[1] + 22) return;
        blockers.current.push(object);
      });
      PROBES.forEach(([x, z], index) => {
        raycaster.set(new THREE.Vector3(player[0] + x, player[1] + 20, player[2] + z), new THREE.Vector3(0, -1, 0));
        raycaster.far = 42;
        const hits = rayHits.current;
        hits.length = 0;
        raycaster.intersectObjects(blockers.current, false, hits);
        const roof = hits.find((hit) => hit.point.y > player[1] + 1.8);
        const ground = hits.find((hit) => hit.point.y <= player[1] + 1.8);
        const sheltered = roof !== undefined;
        probes.current[index] = {
          ceiling: sheltered ? 0 : resolveRainCeiling(null, null, player[1]),
          groundY: ground?.point.y ?? player[1],
          sheltered,
        };
      });
    }

    const wind = resolveWeatherWind("rain", amount);
    const count = Math.floor(getRainParticleBudget(quality) * amount);
    const rain = rainMesh.current;
    if (rain) {
      rain.count = count;
      dropMaterial.opacity = 0.16 + amount * 0.38;
      drops.current.slice(0, count).forEach((drop, index) => {
        drop.y -= drop.speed * dt;
        drop.x += wind.x * wind.speed * dt;
        drop.z += wind.z * wind.speed * dt;
        const cellX = THREE.MathUtils.clamp(Math.round((drop.x + 12) / 12), 0, 2);
        const cellZ = THREE.MathUtils.clamp(Math.round((drop.z + 12) / 12), 0, 2);
        const probe = probes.current[cellZ * 3 + cellX] ?? probes.current[4]!;
        if (probe.sheltered) {
          dummy.position.set(drop.x, 0, drop.z);
          dummy.scale.setScalar(0);
          dummy.updateMatrix();
          rain.setMatrixAt(index, dummy.matrix);
          return;
        }
        dummy.scale.setScalar(1);
        const groundOffset = Math.max(0, probe.groundY - player[1]);
        if (drop.y < groundOffset || drop.y > probe.ceiling) {
          drop.y = Math.max(groundOffset + 0.25, probe.ceiling - random(index, Math.floor(clock.elapsedTime * 7)) * 18);
          drop.x = (random(index, Math.floor(clock.elapsedTime * 11)) - 0.5) * 36;
          drop.z = (random(index, Math.floor(clock.elapsedTime * 13)) - 0.5) * 36;
        }
        dummy.position.set(drop.x, drop.y, drop.z);
        dummy.rotation.set(0, 0, -Math.atan2(wind.x * wind.speed, drop.speed));
        dummy.updateMatrix();
        rain.setMatrixAt(index, dummy.matrix);
      });
      rain.instanceMatrix.needsUpdate = true;
    }

    const centerGround = probes.current[4]?.groundY ?? player[1];
    if (splashMesh.current) {
      const splashCount = probes.current[4]?.sheltered ? 0 : Math.min(28, Math.floor(count / 8));
      splashMesh.current.count = splashCount;
      splashes.current.forEach((splash, index) => {
        splash.age += dt;
        if (splash.age > 0.42) {
          splash.age = 0;
          splash.x = (random(index, Math.floor(clock.elapsedTime * 9)) - 0.5) * 20;
          splash.z = (random(index, Math.floor(clock.elapsedTime * 13)) - 0.5) * 20;
        }
        const progress = Math.min(1, splash.age / 0.42);
        dummy.position.set(splash.x, centerGround - player[1] + 0.025, splash.z);
        dummy.rotation.set(-Math.PI / 2, 0, 0);
        dummy.scale.setScalar(0.25 + progress * 1.6);
        dummy.updateMatrix();
        splashMesh.current!.setMatrixAt(index, dummy.matrix);
        splashColor.setRGB(0.7, 0.84, 0.92).multiplyScalar(1 - progress);
        splashMesh.current!.setColorAt(index, splashColor);
      });
      splashMesh.current.instanceMatrix.needsUpdate = true;
      if (splashMesh.current.instanceColor) splashMesh.current.instanceColor.needsUpdate = true;
    }
  });

  return (
    <>
      <group ref={group} name="weather-rain" visible={false}>
        <instancedMesh ref={rainMesh} args={[dropGeometry, dropMaterial, getRainParticleBudget(quality)]} frustumCulled={false} />
        <instancedMesh ref={splashMesh} args={[splashGeometry, splashMaterial, 28]} frustumCulled={false} />
      </group>
      <group name="weather-puddles" visible={snapshot?.weather === "rain"}>
        <mesh name="rain-puddle-courtyard" position={[-3.2, 0.065, 1.8]} rotation={[-Math.PI / 2, 0, -0.2]} scale={[4.8, 2.1, 1]}>
          <circleGeometry args={[1, 48]} />
          <primitive object={puddleMaterial} attach="material" />
        </mesh>
      </group>
    </>
  );
}
