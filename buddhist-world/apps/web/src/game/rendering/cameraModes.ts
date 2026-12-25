export type CameraMode = "gameplay" | "cinematic" | "photo";

export interface CameraModeProfile {
  fov: number;
  minimumDistance: number;
  lookHeight: number;
  heightOffset: number;
  smoothing: number;
}

export const CAMERA_MODE_PROFILES: Record<CameraMode, CameraModeProfile> = {
  gameplay: { fov: 55, minimumDistance: 0, lookHeight: 0.9, heightOffset: 1.2, smoothing: 14 },
  cinematic: { fov: 46, minimumDistance: 9, lookHeight: 1.05, heightOffset: 1.65, smoothing: 8 },
  photo: { fov: 38, minimumDistance: 12, lookHeight: 1.1, heightOffset: 1.9, smoothing: 10 },
};

export function resolveCameraDistance(mode: CameraMode, userDistance: number, fallbackDistance = 7, maximumDistance = 14): number {
  const minimum = CAMERA_MODE_PROFILES[mode].minimumDistance;
  const maximum = Number.isFinite(maximumDistance) ? Math.max(minimum, maximumDistance) : 14;
  const fallback = Number.isFinite(fallbackDistance) ? Math.min(maximum, Math.max(minimum, fallbackDistance)) : minimum;
  const requested = Number.isFinite(userDistance) ? userDistance : fallback;
  return Math.min(maximum, Math.max(minimum, requested));
}

/** Keep orbit pitch finite and inside the authored ground-to-overhead camera arc. */
export function resolveCameraPitch(pitch: number, fallback = 0.35): number {
  const safeFallback = Number.isFinite(fallback) ? Math.min(1.2, Math.max(-0.1, fallback)) : 0.35;
  return Number.isFinite(pitch) ? Math.min(1.2, Math.max(-0.1, pitch)) : safeFallback;
}

/** Keep the follow camera in front of the nearest Rapier obstruction. */
export function resolveCameraObstructionDistance(
  desiredDistance: number,
  hitDistance: number | null,
  padding = 0.25,
  _minimumDistance = 0.15,
): number {
  const desired = Number.isFinite(desiredDistance) ? Math.max(0, desiredDistance) : 0;
  if (hitDistance === null || !Number.isFinite(hitDistance)) return desired;
  const safePadding = Number.isFinite(padding) ? Math.max(0, padding) : 0.25;
  // Never force the camera beyond a very close hit: doing so puts it inside the wall.
  // minimumDistance is intentionally not used as a lower bound when an obstruction
  // is closer than that distance; zero is safer than crossing the collision surface.
  return Math.min(desired, Math.max(0, hitDistance - safePadding));
}

/** Exponential damping for cinematic FOV transitions; stable across frame rates. */
export function resolveCameraFov(current: number, target: number, smoothing: number, deltaSeconds: number): number {
  const safeTarget = Number.isFinite(target) ? target : 55;
  const safeCurrent = Number.isFinite(current) ? current : safeTarget;
  const safeSmoothing = Number.isFinite(smoothing) ? Math.max(0, smoothing) : 0;
  const safeDelta = Number.isFinite(deltaSeconds) ? Math.max(0, deltaSeconds) : 0;
  const alpha = 1 - Math.exp(-safeSmoothing * safeDelta);
  return safeCurrent + (safeTarget - safeCurrent) * alpha;
}
