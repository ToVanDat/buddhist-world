import { useMemo } from "react";
import { useThree } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import { KTX2Loader } from "three/addons/loaders/KTX2Loader.js";
import type { WebGLRenderer } from "three";
import { GLTFCacheLeaseManager } from "./gltfCacheLeaseManager";

export const gltfCacheLeases = new GLTFCacheLeaseManager();

// KTX2Loader chooses a GPU-supported transcode target, so it must be initialized
// against the active R3F renderer. Share one transcoder per renderer rather than
// creating workers for every foliage/character component.
const ktx2Loaders = new WeakMap<WebGLRenderer, KTX2Loader>();

function getKTX2Loader(renderer: WebGLRenderer): KTX2Loader {
  const cached = ktx2Loaders.get(renderer);
  if (cached) return cached;

  const loader = new KTX2Loader();
  loader.setTranscoderPath("/basis/");
  // Keep transcoding worker memory bounded on 4 GB-class GPUs.
  loader.setWorkerLimit(2);
  loader.detectSupport(renderer);
  ktx2Loaders.set(renderer, loader);
  return loader;
}

/** The owning RegionAssetBoundary acquires the lease before its Suspense child starts loading. */
export function useGLTFWithLease(src: string) {
  const renderer = useThree((state) => state.gl);
  const ktx2Loader = useMemo(() => getKTX2Loader(renderer), [renderer]);

  // Keep Draco and EXT_meshopt_compression decoding enabled, and configure KTX2
  // before GLTFLoader begins parsing textures that use KHR_texture_basisu.
  return useGLTF(src, true, true, (loader) => {
    // Three's KTX2Loader and three-stdlib's GLTFLoader expose the same runtime
    // contract, but their declarations differ on the texture load callback.
    const compatibleLoader = ktx2Loader as unknown as Parameters<typeof loader.setKTX2Loader>[0];
    loader.setKTX2Loader(compatibleLoader);
  });
}
