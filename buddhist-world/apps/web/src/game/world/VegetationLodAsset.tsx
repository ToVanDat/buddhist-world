import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { useGLTFWithLease } from "./gltfCache";
import { Group, Vector3 } from "three";
import { WindSway } from "../lighting/WindSway";
import { VertexWind } from "../lighting/VertexWind";
import type { RegionAssetDef } from "@bw/shared";
import { resolveAssetLodCheckPhase, resolveAssetLodLevel } from "./assetQuality";

type LodAssetDef = NonNullable<RegionAssetDef["lods"]>[number];

function VegetationLodModel({ src, phase, onLoaded }: { src: string; phase: number; onLoaded?: () => void }) {
  const { scene } = useGLTFWithLease(src);
  const instance = useMemo(() => scene.clone(true), [scene]);
  useEffect(() => { onLoaded?.(); }, [onLoaded, src]);
  return (
    <WindSway amplitude={0.022} phase={phase}>
      <VertexWind object={instance} amplitude={0.028} />
    </WindSway>
  );
}

/** Progressive vegetation LOD loading; wind is applied only to the active level. */
export function VegetationLodAsset({ asset, onReady }: {
  asset: RegionAssetDef & { lods: [LodAssetDef, LodAssetDef, LodAssetDef] };
  onReady?: () => void;
}) {
  const rootRef = useRef<Group>(null);
  const camera = useThree((state) => state.camera);
  const assetPosition = useMemo(() => new Vector3(), []);
  const cameraPosition = useMemo(() => new Vector3(), []);
  const lodCheckElapsed = useRef(resolveAssetLodCheckPhase(asset.id));
  const cullDistance = asset.cullDistance ?? 240;
  const initialLevel = useMemo(() => {
    const position = new Vector3(
      asset.position?.[0] ?? 0,
      asset.position?.[1] ?? 0,
      asset.position?.[2] ?? 0,
    );
    camera.getWorldPosition(cameraPosition);
    return resolveAssetLodLevel(cameraPosition.distanceTo(position), 0, asset.lods, cullDistance);
  }, [camera, cameraPosition, asset.position, asset.lods, cullDistance]);
  const requestedRef = useRef(initialLevel);
  const [requestedLevel, setRequestedLevel] = useState(initialLevel);
  const [displayedLevel, setDisplayedLevel] = useState(initialLevel < 0 ? 2 : initialLevel);
  const phase = asset.id.length * 0.37;
  const onLoaded = useCallback(() => {
    if (requestedRef.current === requestedLevel) setDisplayedLevel(requestedLevel);
    onReady?.();
  }, [requestedLevel, onReady]);

  useFrame(({ camera }, delta) => {
    // LOD thresholds have hysteresis, so checking at 10 Hz avoids repeating
    // world-position and distance work for every vegetation/building each frame.
    lodCheckElapsed.current += delta;
    if (lodCheckElapsed.current < 0.1) return;
    lodCheckElapsed.current %= 0.1;
    if (!rootRef.current) return;
    rootRef.current.getWorldPosition(assetPosition);
    camera.getWorldPosition(cameraPosition);
    const distance = cameraPosition.distanceTo(assetPosition);
    const next = resolveAssetLodLevel(distance, requestedRef.current, asset.lods, cullDistance);
    if (next !== requestedRef.current) {
      requestedRef.current = next;
      setRequestedLevel(next);
    }
  });

  const transform = {
    position: asset.position ?? [0, 0, 0] as [number, number, number],
    rotation: asset.rotation ?? [0, 0, 0] as [number, number, number],
    scale: asset.scale ?? [1, 1, 1] as [number, number, number],
  };
  const displayed = asset.lods[Math.max(0, displayedLevel)]!;
  const requested = requestedLevel >= 0 ? asset.lods[requestedLevel]! : null;

  return (
    <group ref={rootRef} visible={asset.render !== false} position={transform.position} rotation={transform.rotation} scale={transform.scale}>
      {requested && requestedLevel === displayedLevel ? (
        <VegetationLodModel src={requested.src} phase={phase} onLoaded={onLoaded} />
      ) : requested ? (
        <Suspense fallback={<VegetationLodModel src={displayed.src} phase={phase} />}>
          <VegetationLodModel key={requestedLevel} src={requested.src} phase={phase} onLoaded={onLoaded} />
        </Suspense>
      ) : null}
    </group>
  );
}
