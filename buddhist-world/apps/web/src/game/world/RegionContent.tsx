import { Component, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ErrorInfo, type ReactNode } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Vector3 } from "three";
import { mergeStaticSceneByMaterial } from "./mergeStaticScene";
import { RigidBody } from "@react-three/rapier";
import { Billboard, Text, useGLTF } from "@react-three/drei";
import { gltfCacheLeases, useGLTFWithLease } from "./gltfCache";
import { DEFAULT_REGION_ID, getRegion, REGIONS, validateRegionManifest, type RegionAssetDef } from "@bw/shared";
import { TempleRegion } from "./TempleRegion";
import { NpcActors } from "../characters/NpcActors";
import { WaypointMarker } from "./WaypointMarker";
import { WorldInteractionProps } from "./WorldInteractionProps";
import { VegetationLodAsset } from "./VegetationLodAsset";
import { StaticLodAsset } from "./StaticLodAsset";
import { InstancedVegetationAsset } from "./InstancedVegetationAsset";
import { TempleArchitecturalLights } from "./TempleArchitecturalLights";
import { WindSway } from "../lighting/WindSway";
import { VertexWind } from "../lighting/VertexWind";
import { BranchBoneWind } from "../lighting/BranchBoneWind";
import { resolveActiveChunkIds } from "./chunkStreaming";
import { useGame } from "../../stores/game";
import { getRegionAssetSources, haveRegionAssetSourcesChanged } from "./regionAssetSources";
import { shouldShowProceduralFallback } from "./proceduralFallback";

interface RegionAssetBoundaryProps {
  asset: RegionAssetDef;
  children: ReactNode;
  onReadyChange?: (ready: boolean) => void;
}


interface RegionAssetBoundaryState {
  failed: boolean;
}

/**
 * Isolates a failed GLB/Suspense load so one optional region asset cannot take
 * down the complete world scene. Failed assets can be retried after clearing
 * the failed loader cache entry.
 */
class RegionAssetErrorBoundary extends Component<RegionAssetBoundaryProps, RegionAssetBoundaryState> {
  override state: RegionAssetBoundaryState = { failed: false };

  static getDerivedStateFromError(): RegionAssetBoundaryState {
    return { failed: true };
  }

  override componentDidUpdate(previous: RegionAssetBoundaryProps) {
    if (!this.state.failed) return;
    if (haveRegionAssetSourcesChanged(previous.asset, this.props.asset)) {
      // A previously ready GLB may fail after its source/LOD changes. Restore
      // the procedural fallback before attempting to load the replacement.
      this.props.onReadyChange?.(false);
      this.setState({ failed: false });
    }
  }

  private retry = () => {
    // Keep the matching fallback visible while the failed asset is retried.
    this.props.onReadyChange?.(false);
    for (const source of getRegionAssetSources(this.props.asset)) useGLTF.clear(source);
    this.setState({ failed: false });
  };

  override componentDidCatch(error: Error, info: ErrorInfo) {
    // Error boundaries otherwise leave the previous ready flag latched true,
    // hiding the only safe visual fallback for this building/vegetation asset.
    this.props.onReadyChange?.(false);
    console.error(
      `[Buddhist World] Failed to load region asset "${this.props.asset.id}" (${this.props.asset.src}).`,
      error,
      info.componentStack,
    );
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    const asset = this.props.asset;
    return (
      <>
        {import.meta.env.DEV && <mesh
          name={`missing-asset-proxy:${asset.id}`}
          position={asset.position ?? [0, 0, 0]}
          rotation={asset.rotation ?? [0, 0, 0]}
          scale={asset.scale ?? [1, 1, 1]}
        >
          <boxGeometry args={[1, 1, 1]} />
          <meshBasicMaterial color="#ff00ff" wireframe />
        </mesh>}
        <Billboard position={asset.position ?? [0, 0, 0]} follow>
          <mesh position={[0, -0.2, -0.02]} onClick={(event) => { event.stopPropagation(); this.retry(); }}>
            <planeGeometry args={[2.8, 0.62]} />
            <meshBasicMaterial color="#30251d" transparent opacity={0.92} depthWrite={false} />
          </mesh>
          <Text
            position={[0, 0, 0]}
            fontSize={0.17}
            color="#fff1d6"
            anchorX="center"
            anchorY="middle"
            textAlign="center"
            maxWidth={2.65}
            outlineWidth={0.006}
            outlineColor="#30251d"
            onClick={(event) => { event.stopPropagation(); this.retry(); }}
          >
            {"Không tải được: " + asset.id + "\nNhấn để thử tải lại"}
          </Text>
        </Billboard>
      </>
    );
  }
}

/** Lease is acquired above Suspense so an in-flight GLTF remains referenced even
 * while its child is suspended; unmounting the owning region releases the lease. */
function RegionAssetBoundary({ asset, children, onReadyChange }: RegionAssetBoundaryProps) {
  const onReadyChangeRef = useRef(onReadyChange);
  onReadyChangeRef.current = onReadyChange;
  const sources = useMemo(
    () => getRegionAssetSources(asset),
    [asset.src, asset.lods],
  );
  useEffect(() => {
    const releases = sources.map((src) => gltfCacheLeases.retain(src, () => useGLTF.clear(src)));
    return () => {
      releases.forEach((release) => release());
      onReadyChangeRef.current?.(false);
    };
  }, [sources]);
  return <RegionAssetErrorBoundary asset={asset}>{children}</RegionAssetErrorBoundary>;
}

/** Assets are loaded only while their owning region is active. */
function RegionAsset({ asset, phase, onLoaded }: { asset: RegionAssetDef; phase: number; onLoaded?: () => void }) {
  if (asset.collision === false && asset.lods) {
    const withLods = asset as RegionAssetDef & { lods: [NonNullable<RegionAssetDef["lods"]>[number], NonNullable<RegionAssetDef["lods"]>[number], NonNullable<RegionAssetDef["lods"]>[number]] };
    const isFoliage = /vegetation|tree|bodhi|bamboo|shrub|foliage/i.test(asset.id);
    return isFoliage
      ? <VegetationLodAsset asset={withLods} onReady={onLoaded} />
      : <StaticLodAsset asset={withLods} onReady={onLoaded} />;
  }
  if (asset.collision === false && asset.instances?.length) {
    return <InstancedVegetationAsset asset={asset as RegionAssetDef & { instances: NonNullable<RegionAssetDef["instances"]> }} onLoaded={onLoaded} />;
  }
  return <StaticRegionAsset asset={asset} phase={phase} onLoaded={onLoaded} />;
}

function StaticRegionAsset({ asset, phase, onLoaded }: { asset: RegionAssetDef; phase: number; onLoaded?: () => void }) {
  const { scene } = useGLTFWithLease(asset.src);
  const instance = useMemo(() => scene.clone(true), [scene]);
  // The lotus ecosystem and Bodhi tree are static, non-skinned assets with
  // many meshes. Batch by material to reduce draw calls while retaining the
  // original scene as a safe fallback when a GLTF cannot be merged.
  const optimizedStaticScene = useMemo(
    () => asset.id === "lotus_ecosystem" || asset.id === "hero_bodhi_tree"
      ? mergeStaticSceneByMaterial(instance)
      : null,
    [asset.id, instance],
  );
  useEffect(() => { onLoaded?.(); }, [onLoaded, scene]);
  useEffect(() => () => {
    optimizedStaticScene?.traverse((object) => {
      const mesh = object as import("three").Mesh;
      if (mesh.isMesh) mesh.geometry.dispose();
    });
  }, [optimizedStaticScene]);
  const transform = {
    position: asset.position ?? [0, 0, 0] as [number, number, number],
    rotation: asset.rotation ?? [0, 0, 0] as [number, number, number],
    scale: asset.scale ?? [1, 1, 1] as [number, number, number],
  };
  const isFoliage = asset.collision === false && /vegetation|tree|bodhi|bamboo|shrub|foliage/i.test(asset.id);
  const hasBranchRig = isFoliage && instance.getObjectByProperty("isSkinnedMesh", true) !== undefined;
  instance.visible = asset.render !== false;
  if (optimizedStaticScene) optimizedStaticScene.visible = asset.render !== false;
  return (
    <group position={transform.position} rotation={transform.rotation} scale={transform.scale}>
      {asset.collision === false
        ? isFoliage
          ? hasBranchRig
            ? <BranchBoneWind object={scene} amplitude={0.18} />
            : <WindSway amplitude={0.025} phase={phase}><VertexWind object={optimizedStaticScene ?? instance} amplitude={0.035} /></WindSway>
          : <primitive object={optimizedStaticScene ?? instance} />
        : <RigidBody type="fixed" colliders="trimesh">
            <primitive object={instance} />
          </RigidBody>}
    </group>
  );
}


function RegionChunkLayer({
  region,
  onAssetLoaded,
}: {
  region: NonNullable<ReturnType<typeof getRegion>>;
  onAssetLoaded: (assetId: string, ready: boolean) => void;
}) {
  const camera = useThree((state) => state.camera);
  const cameraPosition = useMemo(() => new Vector3(), []);
  const activeRef = useRef(new Set<string>());
  const [activeIds, setActiveIds] = useState<string[]>([]);
  useFrame(() => {
    if (!region.chunks?.length) return;
    camera.getWorldPosition(cameraPosition);
    // Stream around the player's authoritative local position; camera orbit
    // offsets must not unload the region under the avatar.
    const playerPosition = useGame.getState().playerPosition;
    const center = playerPosition ?? [cameraPosition.x, cameraPosition.y, cameraPosition.z];
    const next = resolveActiveChunkIds(center, region.chunks, activeRef.current, 4);
    if (next.length !== activeRef.current.size || next.some((id) => !activeRef.current.has(id))) {
      activeRef.current = new Set(next);
      setActiveIds(next);
    }
  });
  if (!region.chunks?.length) return null;
  const active = new Set(activeIds);
  return <>{region.assets.map((asset, index) => asset.enabled !== false && asset.chunkId && active.has(asset.chunkId) ? (
    <RegionAssetBoundary key={asset.id} asset={asset} onReadyChange={(ready) => onAssetLoaded(asset.id, ready)}>
      <Suspense fallback={null}><RegionAsset asset={asset} phase={index * 1.173} onLoaded={() => onAssetLoaded(asset.id, true)} /></Suspense>
    </RegionAssetBoundary>
  ) : null)}</>;
}

export function RegionContent({ regionId }: { regionId: string }) {
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const issues = validateRegionManifest(REGIONS);
    if (issues.length) {
      console.groupCollapsed(`[Buddhist World] Region manifest: ${issues.length} issue(s)`);
      for (const issue of issues) {
        console.warn(`[${issue.regionId}] ${issue.path}: ${issue.message}`);
      }
      console.groupEnd();
    }
    const region = REGIONS[regionId];
    if (region && region.assets.length === 0 && region.blockout) {
      console.info(`[Buddhist World] Region "${regionId}" has no streamed GLB assets; documented blockout is active.`);
    }
  }, [regionId]);

  const region = getRegion(regionId);
  const [readyAssetIds, setReadyAssetIds] = useState<ReadonlySet<string>>(() => new Set());
  const robiniaAsset = region?.assets.find((asset) => asset.id === "robinia_trees" && asset.enabled !== false);
  const robiniaTreeCenters = useMemo<readonly [number, number][]>(
    () => (robiniaAsset?.instances ?? []).map((instance) => [instance.position[0], instance.position[2]] as [number, number]),
    [robiniaAsset],
  );
  const updateAssetReadyState = useCallback((assetId: string, ready: boolean) => {
    setReadyAssetIds((current) => {
      if (current.has(assetId) === ready) return current;
      const next = new Set(current);
      if (ready) next.add(assetId);
      else next.delete(assetId);
      return next;
    });
  }, []);
  if (!region) return null;

  const showBlockout = region.blockout ?? regionId === DEFAULT_REGION_ID;
  return (
    <group name={`region:${region.id}`}>
      {showBlockout && regionId === DEFAULT_REGION_ID && <TempleRegion
        showTamQuanProcedural={shouldShowProceduralFallback(readyAssetIds.has("hero_tam_quan"))}
        showMainHallProcedural={shouldShowProceduralFallback(readyAssetIds.has("hero_main_hall"))}
        showBodhiProcedural={shouldShowProceduralFallback(readyAssetIds.has("hero_bodhi_tree"))}
        showLotusProcedural={shouldShowProceduralFallback(readyAssetIds.has("lotus_ecosystem"))}
        showTreesProcedural={shouldShowProceduralFallback(readyAssetIds.has("robinia_trees"))}
        robiniaTreeCenters={robiniaTreeCenters}
      />}
      <WaypointMarker regionId={regionId} />
      <WorldInteractionProps regionId={regionId} readyAssetIds={readyAssetIds} />
      <NpcActors regionId={regionId} />
      {regionId === DEFAULT_REGION_ID && <TempleArchitecturalLights />}
      {region.assets.map((asset, index) => asset.enabled === false || asset.chunkId ? null : (
        <RegionAssetBoundary key={asset.id} asset={asset} onReadyChange={(ready) => updateAssetReadyState(asset.id, ready)}>
          <Suspense fallback={null}><RegionAsset asset={asset} phase={index * 1.173} onLoaded={() => updateAssetReadyState(asset.id, true)} /></Suspense>
        </RegionAssetBoundary>
      ))}
      <RegionChunkLayer key={region.id} region={region} onAssetLoaded={updateAssetReadyState} />
    </group>
  );
}
