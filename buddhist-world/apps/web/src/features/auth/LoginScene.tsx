import { Component, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Sparkles } from "@react-three/drei";
import { useGLTFWithLease } from "../../game/world/gltfCache";
import { DEFAULT_REGION_ID, REGIONS, TEMPLE_LAYOUT } from "@bw/shared";
import { createMountainGeometry } from "../../game/world/TempleProceduralGeometry";
import * as THREE from "three";

function CameraDrift() {
  const lookAt = useRef(new THREE.Vector3(0, 3.6, -1));
  const desiredPosition = useRef(new THREE.Vector3());
  useFrame(({ camera, clock }) => {
    const t = clock.elapsedTime;
    desiredPosition.current.set(
      Math.sin(t * 0.075) * 1.1,
      7.2 + Math.sin(t * 0.11) * 0.2,
      48 + Math.cos(t * 0.06) * 0.6,
    );
    camera.position.lerp(desiredPosition.current, 0.018);
    camera.lookAt(lookAt.current);
  });
  return null;
}

function Mountain({ position, scale, color, seed }: {
  position: [number, number, number];
  scale: [number, number, number];
  color: string;
  seed: number;
}) {
  const geometry = useMemo(() => createMountainGeometry(2, 2, 2, seed, 32), [seed]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <mesh geometry={geometry} position={position} scale={scale} castShadow receiveShadow>
    <meshStandardMaterial color={color} roughness={0.96} />
  </mesh>;
}

type LoginSceneAsset = {
  id: string;
  src: string;
  position: [number, number, number];
  scale?: [number, number, number];
};

// The shared region manifest is the single source of truth for asset paths and transforms.
const LOGIN_SCENE_ASSET_IDS = new Set([
  "hero_tam_quan",
  "hero_main_hall",
  "hero_bodhi_tree",
  "lotus_ecosystem",
]);
const LOGIN_SCENE_ASSETS: LoginSceneAsset[] = (REGIONS[DEFAULT_REGION_ID]?.assets ?? [])
  .filter((asset) => asset.enabled !== false && LOGIN_SCENE_ASSET_IDS.has(asset.id) && asset.position !== undefined)
  .map((asset) => ({
    id: asset.id,
    src: asset.src,
    position: asset.position!,
    scale: asset.scale,
  }));

class LoginAssetBoundary extends Component<{ assetId: string; children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidCatch(error: Error) {
    console.warn(`[Buddhist World] Login scene asset failed: ${this.props.assetId}`, error);
  }

  override render() {
    return this.state.failed ? null : this.props.children;
  }
}

function LoadedLoginAsset({ asset }: { asset: LoginSceneAsset }) {
  const { scene } = useGLTFWithLease(asset.src);
  const instance = useMemo(() => scene.clone(true), [scene]);
  return <primitive object={instance} name={asset.id} position={asset.position} scale={asset.scale ?? [1, 1, 1]} />;
}

function LoginArchitecture() {
  return (
    <group name="login-temple-architecture">
      {LOGIN_SCENE_ASSETS.map((asset) => (
        <LoginAssetBoundary key={asset.id} assetId={asset.id}>
          <Suspense fallback={null}>
            <LoadedLoginAsset asset={asset} />
          </Suspense>
        </LoginAssetBoundary>
      ))}
    </group>
  );
}

function WaterSurface() {
  const material = useRef<THREE.ShaderMaterial>(null);
  const uniforms = useMemo(() => ({ uTime: { value: 0 }, uColor: { value: new THREE.Color("#315b59") } }), []);
  useFrame(({ clock }) => { if (material.current) material.current.uniforms["uTime"]!.value = clock.elapsedTime; });
  return <mesh rotation-x={-Math.PI / 2} position={[TEMPLE_LAYOUT.pond.center[0], TEMPLE_LAYOUT.pond.waterSurfaceY, TEMPLE_LAYOUT.pond.center[2]]}>
    <circleGeometry args={[Math.min(...TEMPLE_LAYOUT.pond.halfExtents), 96]} />
    <shaderMaterial ref={material} uniforms={uniforms} transparent vertexShader={`
      uniform float uTime; varying vec2 vUv; varying float vWave;
      void main(){ vUv=uv; vec3 p=position; float d=length(p.xy);
      float w=sin(d*7.0-uTime*1.35)*0.018+sin(p.x*3.2+uTime*.7)*.009;
      p.z+=w; vWave=w; gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.0); }`} fragmentShader={`
      uniform float uTime; uniform vec3 uColor; varying vec2 vUv; varying float vWave;
      void main(){ float r=.5+.5*sin(length(vUv-.5)*95.0-uTime*1.7);
      float glint=smoothstep(.88,1.0,r)*.2; vec3 c=uColor+vec3(.24,.22,.14)*glint+vec3(vWave*1.8);
      gl_FragColor=vec4(c,.94); }`} />
  </mesh>;
}

function MistLayer({ position, width, opacity, speed }: { position: [number, number, number]; width: number; opacity: number; speed: number }) {
  const ref = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => { if (ref.current) ref.current.position.x = position[0] + Math.sin(clock.elapsedTime * speed) * 1.4; });
  return <mesh ref={ref} position={position} scale={[width, 2.2, 1]}>
    <planeGeometry args={[1, 1]} /><meshBasicMaterial color="#e4e7d8" transparent opacity={opacity} depthWrite={false} />
  </mesh>;
}

function World({ lowQuality }: { lowQuality: boolean }) {
  return <>
    <color attach="background" args={["#a8b5ad"]} />
    <fog attach="fog" args={["#b5c0b5", 24, 78]} />
    <ambientLight intensity={0.68} color="#d8e0d4" />
    <hemisphereLight args={["#dce8e7", "#4a5140", 1.15]} />
    <directionalLight position={[-12, 18, 9]} intensity={2.25} color="#ffe1ae" castShadow shadow-mapSize={[2048, 2048]} />
    <pointLight position={[0, 5, -12]} intensity={22} distance={28} color="#e5b879" />
    <Mountain position={[-19, 4, -31]} scale={[12, 13, 8]} color="#778675" seed={2} />
    <Mountain position={[-7, 3, -36]} scale={[13, 10, 8]} color="#899787" seed={5} />
    <Mountain position={[10, 4, -38]} scale={[15, 14, 9]} color="#718273" seed={9} />
    <Mountain position={[23, 2, -30]} scale={[12, 11, 8]} color="#8b9682" seed={12} />
    <mesh rotation-x={-Math.PI / 2} position={[0, -0.12, -8]} receiveShadow>
      <planeGeometry args={[100, 100]} />
      <meshStandardMaterial color="#667458" roughness={1} />
    </mesh>
    <WaterSurface />
    <LoginArchitecture />
    <MistLayer position={[-10, 1.8, -22]} width={25} opacity={0.11} speed={0.025} />
    <MistLayer position={[9, 2.2, -29]} width={30} opacity={0.09} speed={0.018} />
    <Sparkles count={lowQuality ? 24 : 90} scale={[34, 10, 38]} size={lowQuality ? 1.4 : 1.8} speed={0.12} opacity={0.35} color="#f3dfb7" />
    <CameraDrift />
  </>;
}

function AmbienceControl({ active }: { active: boolean }) {
  const [enabled, setEnabled] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const audio = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const player = new Audio("/assets/audio/Temple%20chanting%20interior.mp3");
    player.loop = true;
    player.preload = "none";
    player.volume = 0.22;
    audio.current = player;
    return () => {
      player.pause();
      player.currentTime = 0;
      audio.current = null;
    };
  }, []);

  useEffect(() => {
    if (active) return;
    audio.current?.pause();
    setEnabled(false);
  }, [active]);

  async function toggle() {
    if (!active) return;
    const player = audio.current;
    if (!player) return;
    if (enabled) {
      player.pause();
      setEnabled(false);
      return;
    }
    setUnavailable(false);
    try {
      await player.play();
      setEnabled(true);
    } catch {
      setUnavailable(true);
      setEnabled(false);
    }
  }

  return (
    <div className="ambience-control">
      <button className="ambience-toggle" type="button" onClick={() => void toggle()} aria-pressed={enabled}>
        {enabled ? "♫ TẮT ÂM THANH" : "♪ NGHE KHÔNG GIAN CHÙA"}
      </button>
      {unavailable && <span className="ambience-error" role="status">Không thể phát âm thanh. Vui lòng thử lại.</span>}
    </div>
  );
}

export function LoginScene({ active = true }: { active?: boolean }) {
  const [lowQuality,setLowQuality]=useState(false);
  const [reduced,setReduced]=useState(false);
  useEffect(()=>{
    const coarsePointer = window.matchMedia("(pointer: coarse)");
    const compactViewport = window.matchMedia("(max-width: 720px)");
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updateQuality = () => setLowQuality(coarsePointer.matches || compactViewport.matches);
    const updateMotion = () => setReduced(reducedMotion.matches);
    updateQuality();
    updateMotion();
    coarsePointer.addEventListener("change", updateQuality);
    compactViewport.addEventListener("change", updateQuality);
    reducedMotion.addEventListener("change", updateMotion);
    return () => {
      coarsePointer.removeEventListener("change", updateQuality);
      compactViewport.removeEventListener("change", updateQuality);
      reducedMotion.removeEventListener("change", updateMotion);
    };
  },[]);
  return <div className="login-world">
    <Canvas shadows={!lowQuality} dpr={lowQuality?[0.7,1]:[1,1.5]} frameloop={!active || reduced ? "demand" : "always"} camera={{position:[0,7.2,48],fov:48,near:.1,far:180}}>
      <World lowQuality={lowQuality} />
    </Canvas>
    <div className="login-world-vignette" />
    <AmbienceControl active={active} />
  </div>;
}
