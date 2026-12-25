/** Keep a procedural visual only until its authored GLB is ready. */
export function shouldShowProceduralFallback(assetReady: boolean): boolean {
  return !assetReady;
}
