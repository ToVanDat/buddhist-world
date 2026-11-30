import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { useWorldEnvironment } from "../../stores/worldEnvironment";
import { useGame } from "../../stores/game";

function makeBolt(seed: number): THREE.BufferGeometry {
  const points: THREE.Vector3[] = [];
  let x = Math.sin(seed * 12.7) * 2.4;
  let z = Math.cos(seed * 7.3) * 2.4;
  for (let i = 0; i <= 12; i += 1) {
    const y = 18 - i * 1.45;
    points.push(new THREE.Vector3(x, y, z));
    x += Math.sin(seed * 3.2 + i * 9.7) * 0.9;
    z += Math.cos(seed * 4.8 + i * 8.1) * 0.9;
  }
  return new THREE.BufferGeometry().setFromPoints(points);
}

export function LightningWeatherEffect() {
  const group = useRef<THREE.Group>(null);
  const light = useRef<THREE.PointLight>(null);
  const material = useMemo(() => new THREE.LineBasicMaterial({ color: "#c7d9ff", transparent: true, opacity: 0.8, toneMapped: false }), []);
  const snapshot = useWorldEnvironment((state) => state.snapshot);
  const intensity = snapshot?.weather === "rain" ? snapshot.weatherIntensity : 0;
  const geometry = useMemo(() => makeBolt(41), []);
  const bolt = useMemo(() => new THREE.Line(geometry, material), [geometry, material]);
  useEffect(() => () => { bolt.geometry.dispose(); material.dispose(); }, [bolt, material]);
  const state = useRef({ next: 3.5, flash: 0, seed: 41 });
  useFrame(({ clock }, delta) => {
    const current = state.current;
    const rain = THREE.MathUtils.clamp(Number.isFinite(intensity) ? intensity : 0, 0, 1);
    const dt = Math.min(delta, 0.1);
    if (rain <= 0.01) {
      current.flash = 0;
      current.next = 3.5;
      if (group.current) group.current.visible = false;
      if (light.current) light.current.intensity = 0;
      material.opacity = 0;
      return;
    }
    current.next -= dt;
    current.flash = Math.max(0, current.flash - dt * 4.4);
    if (rain > 0.68 && current.next <= 0) {
      current.seed += 1;
      const nextBolt = makeBolt(current.seed);
      bolt.geometry.dispose();
      bolt.geometry = nextBolt;
      group.current?.children.forEach((child) => { if (child instanceof THREE.Line) child.geometry = nextBolt; });
      const player = useGame.getState().playerPosition ?? [0, 0, 0];
      group.current?.position.set(player[0] + Math.sin(clock.elapsedTime * 1.7) * 38, 0, player[2] - 28 - (current.seed % 3) * 18);
      current.flash = 1;
      current.next = 5 + Math.random() * 13;
    }
    if (group.current) group.current.visible = current.flash > 0.03;
    if (light.current) light.current.intensity = current.flash * rain * 6;
    material.opacity = current.flash > 0.03 ? 0.18 + current.flash * 0.82 : 0;
  });
  return (
    <group ref={group} name="weather-lightning" visible={false}>
      <primitive object={bolt} />
      <pointLight ref={light} color="#adc8ff" intensity={0} distance={110} decay={2} />
    </group>
  );
}
