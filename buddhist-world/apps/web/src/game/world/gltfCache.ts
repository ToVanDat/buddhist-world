import { useGLTF } from "@react-three/drei";
import { GLTFCacheLeaseManager } from "./gltfCacheLeaseManager";
export const gltfCacheLeases = new GLTFCacheLeaseManager();

/** The owning RegionAssetBoundary acquires the lease before its Suspense child starts loading. */
export function useGLTFWithLease(src: string) {
  // Keep both standard Draco and EXT_meshopt_compression decoding explicitly enabled.
  // Drei currently enables Meshopt by default; make the runtime asset contract explicit.
  return useGLTF(src, true, true);
}
