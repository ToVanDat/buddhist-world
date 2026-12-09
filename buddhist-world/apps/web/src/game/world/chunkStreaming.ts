import type { RegionChunkDef, Vec3 } from "@bw/shared";
function distanceToBounds(position: Vec3, bounds: RegionChunkDef["bounds"]): number {
  let squared = 0;
  for (let axis = 0; axis < 3; axis += 1) {
    const value = position[axis]!, min = bounds.min[axis]!, max = bounds.max[axis]!;
    const delta = value < min ? min - value : value > max ? value - max : 0;
    squared += delta * delta;
  }
  return Math.sqrt(squared);
}
/** Enter/exit radii create hysteresis and prevent chunk boundary thrashing. */
export function resolveActiveChunkIds(
  position: Vec3,
  chunks: readonly RegionChunkDef[],
  current: ReadonlySet<string>,
  maxActiveChunks = 4,
): string[] {
  const limit = Number.isFinite(maxActiveChunks)
    ? Math.max(0, Math.floor(maxActiveChunks))
    : 4;
  if (limit === 0) return [];

  return chunks.map((chunk) => {
    const wasActive = current.has(chunk.id);
    const distance = distanceToBounds(position, chunk.bounds);
    return {
      id: chunk.id,
      priority: chunk.priority ?? 0,
      distance,
      wasActive,
      active: distance <= (wasActive ? chunk.unloadRadius : chunk.loadRadius),
    };
  }).filter((chunk) => chunk.active)
    // Preserve already-streamed chunks inside their unload radius before admitting
    // new chunks. Otherwise a nearby high-priority chunk can evict the current one
    // at every frame near a boundary and cause repeated GLB mount/unmount cycles.
    .sort((a, b) =>
      Number(b.wasActive) - Number(a.wasActive) ||
      b.priority - a.priority ||
      a.distance - b.distance ||
      a.id.localeCompare(b.id),
    )
    .slice(0, limit)
    .map((chunk) => chunk.id);
}
