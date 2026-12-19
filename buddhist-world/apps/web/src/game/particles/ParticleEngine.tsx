import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Color, InstancedMesh, MeshBasicMaterial, Object3D, PlaneGeometry } from "three";
import { useSettings } from "../../stores/settings";
import { resolveSmokeParticleCount } from "../world/assetQuality";
import { useWorldEnvironment } from "../../stores/worldEnvironment";
import { resolveWindField } from "../lighting/WindField";
import { isBundledSmokeTexture, useSmokeTexture } from "./smokeTexture";

export interface SmokeEmitterProps {
  /** Local-space position of the ember / incense source. */
  position?: [number, number, number];
  /** Maximum visible particles. Keep this modest for mobile. */
  count?: number;
  /** Rise distance in metres. */
  rise?: number;
  /** Seconds for one particle to travel through the emitter. */
  lifetime?: number;
  /** Ambient wind drift in metres. */
  wind?: [number, number, number];
  enabled?: boolean;
}

/**
 * Shared lightweight particle primitive for incense smoke and future ambient
 * effects. It uses one InstancedMesh draw call; no per-particle React state.
 * This is a stylised real-time smoke approximation, not volumetric simulation.
 */
export function SmokeEmitter({
  position = [0, 0, 0],
  count = 18,
  rise = 1.65,
  lifetime = 5.2,
  wind = [0.035, 0, 0.018],
  enabled = true,
}: SmokeEmitterProps) {
  const mesh = useRef<InstancedMesh>(null);
  const quality = useSettings((state) => state.quality);
  const environment = useWorldEnvironment((state) => state.snapshot);
  const particleCount = resolveSmokeParticleCount(count, quality);
  const safeRise = Number.isFinite(rise) ? rise : 1.65;
  const safeLifetime = Number.isFinite(lifetime) ? Math.max(0.5, lifetime) : 5.2;
  const safeWind: [number, number, number] = [
    Number.isFinite(wind[0]) ? wind[0] : 0,
    Number.isFinite(wind[1]) ? wind[1] : 0,
    Number.isFinite(wind[2]) ? wind[2] : 0,
  ];
  const dummy = useMemo(() => new Object3D(), []);
  const geometry = useMemo(() => new PlaneGeometry(1, 1), []);
  const texture = useSmokeTexture();
  const material = useMemo(() => new MeshBasicMaterial({ color: "#c9c5b9", map: texture, transparent: true, opacity: 0.48, depthWrite: false, vertexColors: true }), [texture]);
  const color = useMemo(() => new Color(), []);
  useEffect(() => () => {
    geometry.dispose();
    if (!isBundledSmokeTexture(texture)) texture.dispose();
    material.dispose();
  }, [geometry, texture, material]);
  const phases = useMemo(
    () => Array.from({ length: particleCount }, (_, i) => i / particleCount),
    [particleCount],
  );
  const elapsed = useRef(0);

  useFrame(({ clock, camera }, delta) => {
    const instance = mesh.current;
    if (!instance) return;
    if (!enabled) {
      // Skip wind sampling and particle simulation while this emitter is hidden.
      instance.visible = false;
      return;
    }
    instance.visible = true;
    const duration = safeLifetime;
    const windField = resolveWindField(
      environment?.weather ?? "clear",
      environment?.weatherIntensity ?? 0,
      clock.elapsedTime,
    );
    const worldWindX = windField.directionX * windField.speed * windField.strength * 0.025;
    const worldWindZ = windField.directionZ * windField.speed * windField.strength * 0.025;
    elapsed.current = (elapsed.current + Math.min(delta, 0.05)) % duration;
    phases.forEach((offset, index) => {
      const phase = (elapsed.current / duration + offset) % 1;
      const envelope = Math.sin(Math.PI * phase);
      const sway = Math.sin(elapsed.current * 1.7 + index * 2.13);
      dummy.position.set(
        position[0] + (safeWind[0] + worldWindX) * phase * 5 + sway * (0.025 + phase * 0.075),
        position[1] + phase * safeRise,
        position[2] + (safeWind[2] + worldWindZ) * phase * 5 + Math.cos(elapsed.current * 1.1 + index) * 0.025,
      );
      const scale = (0.075 + phase * 0.2) * (0.55 + envelope * 0.45);
      dummy.scale.set(scale * (0.85 + (index % 3) * 0.12), scale * 1.25, 1);
      dummy.quaternion.copy(camera.quaternion);
      dummy.rotateZ(elapsed.current * 0.12 + index * 0.41 + sway * 0.08);
      dummy.updateMatrix();
      instance.setMatrixAt(index, dummy.matrix);
      color.setRGB(0.72 + envelope * 0.12, 0.71 + envelope * 0.12, 0.67 + envelope * 0.13);
      instance.setColorAt(index, color);
    });
    instance.instanceMatrix.needsUpdate = true;
    if (instance.instanceColor) instance.instanceColor.needsUpdate = true;
  });

  return (
    <instancedMesh ref={mesh} args={[geometry, material, phases.length]} position={[0, 0, 0]} frustumCulled={false} />
  );
}
