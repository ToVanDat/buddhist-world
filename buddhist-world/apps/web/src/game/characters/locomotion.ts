import { isInsideLotusPondFootprint, TEMPLE_LAYOUT } from "@bw/shared";

export type HorizontalVelocity = readonly [x: number, z: number];

export const DEFAULT_PLAYER_YAW = 0;

/** Normalize finite yaw values and recover safely from malformed network/input data. */
export function resolveFiniteYaw(yaw: number, fallback = DEFAULT_PLAYER_YAW): number {
  const value = Number.isFinite(yaw) ? yaw : Number.isFinite(fallback) ? fallback : DEFAULT_PLAYER_YAW;
  const fullTurn = Math.PI * 2;
  // Use a half-open interval so odd multiples of PI always resolve to -PI,
  // avoiding platform-dependent signed-zero behavior from atan2(sin, cos).
  return ((value + Math.PI) % fullTurn + fullTurn) % fullTurn - Math.PI;
}


/** Reject malformed spawn/network coordinates before they enter Rapier. */
export function isFiniteWorldPosition(position: readonly number[]): position is readonly [number, number, number] {
  return position.length === 3 && position.every(Number.isFinite);
}

export function resolveFiniteSpawnPosition(
  position: readonly number[],
  fallback: readonly [number, number, number] = TEMPLE_LAYOUT.spawns.mainEntrance.position,
): [number, number, number] {
  return isFiniteWorldPosition(position) ? [...position] : [...fallback];
}

/** Resolve a spawn only when it is finite and inside the authored playable region. */
export function resolvePlayableSpawnPosition(
  position: readonly number[],
  fallback: readonly [number, number, number] = TEMPLE_LAYOUT.spawns.mainEntrance.position,
): [number, number, number] {
  if (isWithinWorldBounds(position, TEMPLE_LAYOUT.bounds, 0)) return [...position] as [number, number, number];
  if (isWithinWorldBounds(fallback, TEMPLE_LAYOUT.bounds, 0)) return [...fallback];
  return [...TEMPLE_LAYOUT.spawns.mainEntrance.position];
}

/** Reject positions beyond the authored playable region, including a small physics tolerance. */
export function isWithinWorldBounds(
  position: readonly number[],
  bounds: { min: readonly [number, number, number]; max: readonly [number, number, number] } = TEMPLE_LAYOUT.bounds,
  margin = 1.5,
): boolean {
  if (!isFiniteWorldPosition(position) || !Number.isFinite(margin) || margin < 0) return false;
  if (
    !isFiniteWorldPosition(bounds.min) ||
    !isFiniteWorldPosition(bounds.max) ||
    bounds.min.some((value, axis) => value >= bounds.max[axis]!)
  ) return false;
  return position.every((value, axis) =>
    value >= bounds.min[axis]! - margin && value <= bounds.max[axis]! + margin,
  );
}

export const PLAYER_CAPSULE_HALF_HEIGHT = 0.45;
export const PLAYER_CAPSULE_RADIUS = 0.35;
export const PLAYER_CAPSULE_HALF_EXTENT = PLAYER_CAPSULE_HALF_HEIGHT + PLAYER_CAPSULE_RADIUS;
/** Physical radius also covers the wider stone/wood footings beneath temple columns. */
export const TEMPLE_COLUMN_COLLIDER_RADIUS = 0.55;
export const MEDITATION_APPROACH_DISTANCE = 1.75;
export const GROUND_PROBE_OFFSET = 0.08;
export const GROUND_PROBE_DISTANCE = 0.18;

/** Start the ground ray just above the capsule bottom, not at its center. */
export function resolveGroundProbeOrigin(position: readonly [number, number, number]): [number, number, number] {
  return [
    position[0],
    position[1] - PLAYER_CAPSULE_HALF_EXTENT + GROUND_PROBE_OFFSET,
    position[2],
  ];
}

/** Stable point in front of the cushion where the player can stop before sitting. */
export function resolveMeditationApproachPoint(
  spot: readonly [number, number, number],
  yaw: number,
  distance = MEDITATION_APPROACH_DISTANCE,
): [number, number, number] {
  return [
    spot[0] - Math.sin(yaw) * distance,
    spot[1],
    spot[2] - Math.cos(yaw) * distance,
  ];
}


/** True only while the player's capsule intersects the shallow-water band of the lotus pond. */
export function isPlayerWading(position: readonly [number, number, number]): boolean {
  if (!position.every(Number.isFinite)) return false;
  const waterTop = TEMPLE_LAYOUT.pond.waterSurfaceY;
  const capsuleBottom = position[1] - PLAYER_CAPSULE_HALF_EXTENT;
  const capsuleTop = position[1] + PLAYER_CAPSULE_HALF_EXTENT;
  // The lower bound follows the authored pond depth; the upper bound prevents
  // bridges, balconies and raised paths over the pond from applying water drag.
  return isInsideLotusPondFootprint(position) &&
    capsuleBottom <= waterTop + 0.15 &&
    capsuleTop >= TEMPLE_LAYOUT.pond.collisionBottomY;
}

const MAX_FRAME_DELTA = 0.05;

/** Clamp the render-frame delta before it reaches physics, animation or camera math. */
export function resolveFrameDelta(deltaSeconds: number): number {
  return Number.isFinite(deltaSeconds) ? Math.max(0, Math.min(deltaSeconds, MAX_FRAME_DELTA)) : 0;
}

/** A ground ray can still touch the floor briefly after take-off; upward velocity must block a second jump. */
export function canPlayerJump(grounded: boolean, verticalVelocity: number, maximumGroundedUpwardSpeed = 0.15): boolean {
  if (!grounded || !Number.isFinite(verticalVelocity) || !Number.isFinite(maximumGroundedUpwardSpeed)) return false;
  return verticalVelocity <= Math.max(0, maximumGroundedUpwardSpeed);
}

const GROUNDED_ACCELERATION = 14;
const GROUNDED_BRAKING = 18;
const AIR_ACCELERATION = 5;
const AIR_BRAKING = 2.5;

/**
 * Move horizontal velocity toward the requested velocity with bounded acceleration.
 * The controller remains server-authoritative; this only shapes local physical movement.
 */
export function resolveHorizontalVelocity(
  current: HorizontalVelocity,
  target: HorizontalVelocity,
  deltaSeconds: number,
  grounded: boolean,
): [number, number] {
  // Never allow malformed joystick/network/physics values to propagate into Rapier.
  if (![current[0], current[1], target[0], target[1]].every(Number.isFinite)) return [0, 0];
  const dt = resolveFrameDelta(deltaSeconds);
  if (dt === 0) return [current[0], current[1]];

  const dx = target[0] - current[0];
  const dz = target[1] - current[1];
  const difference = Math.hypot(dx, dz);
  if (difference < 1e-6) return [target[0], target[1]];

  const targetSpeed = Math.hypot(target[0], target[1]);
  const acceleration = targetSpeed > 0.01
    ? (grounded ? GROUNDED_ACCELERATION : AIR_ACCELERATION)
    : (grounded ? GROUNDED_BRAKING : AIR_BRAKING);
  const maxChange = acceleration * dt;

  if (difference <= maxChange) return [target[0], target[1]];
  const scale = maxChange / difference;
  return [current[0] + dx * scale, current[1] + dz * scale];
}
