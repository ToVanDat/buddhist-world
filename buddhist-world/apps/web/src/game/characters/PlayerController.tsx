import { useEffect, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { CapsuleCollider, RigidBody, useRapier, type RapierRigidBody } from "@react-three/rapier";
import { Group, PerspectiveCamera, Vector3 } from "three";
import { ANIMATIONS, CLIENT_SEND_HZ, DEFAULT_REGION_ID, TEMPLE_LAYOUT, type Vec3 } from "@bw/shared";
import { input, isGameplayInputBlocked } from "../core/input";
import { correction, sendState, sendWorldInteraction } from "../multiplayer/socket";
import { useNet } from "../../stores/net";
import { useSettings } from "../../stores/settings";
import { findNearbyWorldInteraction } from "../interactions/worldInteractions";
import { PlaceholderAvatar } from "./PlaceholderAvatar";
import { GLBAvatarWithFallback } from "./GLBAvatar";
import {
  GROUND_PROBE_DISTANCE,
  canPlayerJump,
  PLAYER_CAPSULE_HALF_EXTENT,
  PLAYER_CAPSULE_HALF_HEIGHT,
  PLAYER_CAPSULE_RADIUS,
  resolveMeditationApproachPoint,
  resolveGroundProbeOrigin,
  isWithinWorldBounds,
  resolvePlayableSpawnPosition,
  isPlayerWading,
  resolveHorizontalVelocity,
  resolveFrameDelta,
  resolveFiniteYaw,
} from "./locomotion";

const PLAYER_MODEL_URL = import.meta.env.VITE_PLAYER_MODEL_URL?.trim() || "/assets/characters/char_main_monk.glb";
import { useGame } from "../../stores/game";
import { CAMERA_MODE_PROFILES, resolveCameraDistance, resolveCameraObstructionDistance, resolveCameraFov, resolveCameraPitch } from "../rendering/cameraModes";
import { resolveAudioEnvelope } from "../audio/worldAudio";

const WALK = 4.2, RUN = 7.2, JUMP_V = 6;
const MEDITATION_APPROACH_SPEED = 2.1;
const MEDITATION_STOP_RADIUS = 0.18;
const _cam = new Vector3(), _look = new Vector3(), _cameraDirection = new Vector3();

export function PlayerController({ start, startYaw }: { start: Vec3; startYaw: number }) {
  const regionId = useNet((state) => state.regionId) ?? DEFAULT_REGION_ID;
  const safeStart = resolvePlayableSpawnPosition(start);
  const body = useRef<RapierRigidBody>(null);
  const visual = useRef<Group>(null);
  const footstepAudio = useRef<HTMLAudioElement | null>(null);
  const footstepEnvelope = useRef(0);
  const { world, rapier } = useRapier();
  const facing = useRef(resolveFiniteYaw(startYaw));
  const sendAcc = useRef(0);
  const positionAcc = useRef(0);
  // Static world-interaction lookups do not need to scan on every render frame.
  // Keep the latest valid result for input handling and refresh it at 10 Hz.
  const interactionProbeAcc = useRef(0.1);
  const nearbyInteractionRef = useRef<ReturnType<typeof findNearbyWorldInteraction>>(null);
  const anim = useRef<(typeof ANIMATIONS)[number]>("idle");
  const meditationApproach = useRef<Vec3 | null>(null);

  // Reuse the project's existing monk-footstep recording; do not synthesize replacement sounds.
  useEffect(() => {
    if (typeof Audio === "undefined") return;
    const audio = new Audio("/assets/audio/buddist_monk_chain.mp3");
    audio.loop = true;
    audio.preload = "auto";
    audio.volume = 0;
    footstepAudio.current = audio;
    const onVisibilityChange = () => {
      if (document.visibilityState !== "visible") {
        footstepEnvelope.current = 0;
        audio.volume = 0;
        audio.pause();
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      audio.pause();
      audio.currentTime = 0;
      if (footstepAudio.current === audio) footstepAudio.current = null;
    };
  }, []);

  // A new region spawn remounts this controller; align orbit camera and avatar yaw.
  useEffect(() => {
    const safeYaw = resolveFiniteYaw(startYaw);
    facing.current = safeYaw;
    useGame.getState().setPlayerYaw(safeYaw);
    input.yaw = safeYaw;
    if (visual.current) visual.current.rotation.y = safeYaw;
  }, [startYaw]);

  useFrame((state, dtRaw) => {
    const b = body.current; if (!b) return;
    const dt = resolveFrameDelta(dtRaw);
    if (correction.position) {
      if (isWithinWorldBounds(correction.position)) {
        b.setTranslation({ x: correction.position[0], y: correction.position[1], z: correction.position[2] }, true);
        b.setLinvel({ x: 0, y: 0, z: 0 }, true);
      }
      // Always consume the correction; malformed server data must never enter Rapier.
      correction.position = null;
    }
    let t = b.translation();
    if (!isWithinWorldBounds([t.x, t.y, t.z])) {
      // Recover a corrupted physics body before its coordinates reach gameplay, camera or networking.
      b.setTranslation({ x: safeStart[0], y: safeStart[1], z: safeStart[2] }, true);
      b.setLinvel({ x: 0, y: 0, z: 0 }, true);
      t = b.translation();
    }
    positionAcc.current += dt;
    if (positionAcc.current >= 0.25) {
      positionAcc.current = 0;
      useGame.getState().setPlayerPosition([t.x, t.y, t.z]);
      useGame.getState().setPlayerYaw(facing.current);
    }
    // Probe just below the capsule; a center-origin ray incorrectly reports grounded
    // while the player is still visibly above the floor during spawn/fall.
    const probeOrigin = resolveGroundProbeOrigin([t.x, t.y, t.z]);
    const ray = new rapier.Ray(
      { x: probeOrigin[0], y: probeOrigin[1], z: probeOrigin[2] },
      { x: 0, y: -1, z: 0 },
    );
    const grounded = !!world.castRay(ray, GROUND_PROBE_DISTANCE, true, undefined, undefined, undefined, b);
    const currentPosition: Vec3 = [t.x, t.y, t.z];
    // Keep camera and movement math finite even if an input source supplies a bad yaw.
    input.yaw = resolveFiniteYaw(input.yaw, facing.current);
    const game = useGame.getState();
    interactionProbeAcc.current += dt;
    if (interactionProbeAcc.current >= 0.1) {
      interactionProbeAcc.current %= 0.1;
      nearbyInteractionRef.current = findNearbyWorldInteraction(currentPosition, regionId, game.npcStates);
      if (game.nearbyInteraction?.id !== (nearbyInteractionRef.current?.id ?? null)) {
        game.setNearbyInteraction(nearbyInteractionRef.current);
      }
    }
    const meditationSpot = TEMPLE_LAYOUT.meditationSpot;
    const ritualSpotNearby = regionId === "temple_complex" &&
      Math.hypot(t.x - meditationSpot.position[0], t.z - meditationSpot.position[2]) <= 2.8 &&
      Math.abs(t.y - meditationSpot.playerCenterY) <= 2.5;
    const inShallowWater = regionId === "temple_complex" && isPlayerWading(currentPosition);
    if (game.nearbyRitualSpot !== ritualSpotNearby) game.setNearbyRitualSpot(ritualSpotNearby);
    const controlsBlocked = isGameplayInputBlocked() || Boolean(game.playerAction) || Boolean(meditationApproach.current) || game.cameraMode === "photo";
    const nearbyInteraction = nearbyInteractionRef.current;
    const interactionQueued = input.interactQueued;
    input.interactQueued = false;
    if (interactionQueued && !isGameplayInputBlocked() && game.cameraMode !== "photo") {
      if (game.playerAction) {
        if (game.playerAction === "meditate") game.finishPlayerAction();
      } else if (meditationApproach.current) {
        meditationApproach.current = null;
      } else if (nearbyInteraction && grounded) {
        meditationApproach.current = null;
        const action = nearbyInteraction.kind === "bell" ? "ringBell"
          : nearbyInteraction.kind === "incense" ? "incense"
          : nearbyInteraction.kind === "buddha" || nearbyInteraction.kind === "altar" ? "prostrate"
          : null;
        if (action) {
          const target = nearbyInteraction.position;
          facing.current = Math.atan2(target[0] - t.x, target[2] - t.z);
          game.startPlayerAction(action);
        }
        sendWorldInteraction(nearbyInteraction.id);
      } else if (ritualSpotNearby && grounded && !meditationApproach.current) {
        meditationApproach.current = resolveMeditationApproachPoint(
          [meditationSpot.position[0], t.y, meditationSpot.position[2]], Math.PI,
        );
      }
    }
    const approachTarget = meditationApproach.current;
    if (approachTarget) {
      const offsetX = approachTarget[0] - t.x;
      const offsetZ = approachTarget[2] - t.z;
      const remaining = Math.hypot(offsetX, offsetZ);
      if (!grounded || isGameplayInputBlocked() || game.cameraMode === "photo" || regionId !== "temple_complex" || !ritualSpotNearby) {
        meditationApproach.current = null;
      } else if (remaining <= MEDITATION_STOP_RADIUS) {
        meditationApproach.current = null;
        facing.current = Math.PI;
        b.setLinvel({ x: 0, y: 0, z: 0 }, true);
        game.startPlayerAction("meditate");
      } else {
        facing.current = Math.atan2(offsetX, offsetZ);
        const approachSpeed = Math.min(MEDITATION_APPROACH_SPEED, remaining / Math.max(dt, 1e-4));
        const approachVelocity = resolveHorizontalVelocity([b.linvel().x, b.linvel().z], [offsetX / remaining * approachSpeed, offsetZ / remaining * approachSpeed], dt, true);
        b.setLinvel({ x: approachVelocity[0], y: 0, z: approachVelocity[1] }, true);
      }
    }
    const activeAction = game.playerAction;
    if (activeAction && activeAction !== "meditate" && game.playerActionStartedAt !== null) {
      const actionDuration = activeAction === "prostrate" ? 5200 : activeAction === "incense" ? 3600 : 2200;
      if (Date.now() - game.playerActionStartedAt >= actionDuration) game.finishPlayerAction();
    }

    const actionNow = useGame.getState().playerAction;
    const ix = controlsBlocked || actionNow || meditationApproach.current ? 0 : Math.max(-1, Math.min(1, input.keyX + input.joyX));
    const iz = controlsBlocked || actionNow || meditationApproach.current ? 0 : Math.max(-1, Math.min(1, input.keyZ + input.joyZ));
    const s = Math.sin(input.yaw), c = Math.cos(input.yaw);
    let dx = -s * iz + c * ix, dz = -c * iz - s * ix;
    const mag = Math.hypot(dx, dz);
    const moving = mag > 0.05;
    if (moving) { dx /= Math.max(mag, 1); dz /= Math.max(mag, 1); }
    const running = !controlsBlocked && (input.keySprint || input.touchSprint) && moving;
    const waterMovementScale = inShallowWater ? (running ? 0.38 : 0.52) : 1;
    let speed = moving ? (running ? RUN : WALK) * Math.min(mag, 1) * waterMovementScale : 0;
    if (meditationApproach.current) speed = 0;
    const v = b.linvel();
    let vy = v.y;
    if (!controlsBlocked && input.jumpQueued && canPlayerJump(grounded, v.y)) vy = JUMP_V;
    input.jumpQueued = false;
    const horizontalVelocity = actionNow ? [0, 0] as [number, number] : resolveHorizontalVelocity([v.x, v.z], [dx * speed, dz * speed], dt, grounded);
    if (!meditationApproach.current) {
      b.setLinvel({ x: horizontalVelocity[0], y: actionNow ? 0 : vy, z: horizontalVelocity[1] }, true);
    }
    const actualMoving = meditationApproach.current !== null || Math.hypot(horizontalVelocity[0], horizontalVelocity[1]) > 0.15;
    if (moving) {
      const target = Math.atan2(dx, dz);
      let d = target - facing.current;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      facing.current += d * (1 - Math.exp(-12 * dt));
    }
    if (visual.current) {
      visual.current.rotation.y = facing.current;
      visual.current.position.y = inShallowWater && actualMoving ? Math.sin(Date.now() * 0.009) * 0.018 : 0;
    }
    anim.current = actionNow ?? (!grounded ? "jump" : actualMoving
      ? (Math.hypot(horizontalVelocity[0], horizontalVelocity[1]) > WALK + 0.25 ? "run" : "walk")
      : "idle");

    const footsteps = footstepAudio.current;
    if (footsteps) {
      const volume = useSettings.getState().footstepVolume;
      const shouldPlayFootsteps = volume > 0 && grounded && actualMoving && !actionNow &&
        (typeof document === "undefined" || document.visibilityState === "visible");
      // A short envelope prevents clicks and abrupt ambience cuts when the player
      // starts/stops, changes movement state, or lowers the footstep volume.
      footstepEnvelope.current = resolveAudioEnvelope(
        footstepEnvelope.current,
        shouldPlayFootsteps ? volume : 0,
        dt,
      );
      footsteps.volume = footstepEnvelope.current;
      footsteps.playbackRate = running ? 1.2 : 1;
      if (shouldPlayFootsteps) {
        if (footsteps.paused) void footsteps.play().catch(() => {});
      } else if (!footsteps.paused && footstepEnvelope.current < 0.012) {
        footsteps.pause();
      }
    }

    const cameraMode = useGame.getState().cameraMode;
    const cameraProfile = CAMERA_MODE_PROFILES[cameraMode];
    input.pitch = resolveCameraPitch(input.pitch);
    const cameraDistance = resolveCameraDistance(cameraMode, input.distance);
    const cp = Math.cos(input.pitch);
    _look.set(t.x, t.y + cameraProfile.lookHeight, t.z);
    _cam.set(
      t.x + Math.sin(input.yaw) * cp * cameraDistance,
      t.y + cameraProfile.heightOffset + Math.sin(input.pitch) * cameraDistance,
      t.z + Math.cos(input.yaw) * cp * cameraDistance,
    );
    const desiredDistance = _cameraDirection.copy(_cam).sub(_look).length();
    if (desiredDistance > 0) {
      _cameraDirection.normalize();
      const cameraRay = new rapier.Ray(
        { x: _look.x, y: _look.y, z: _look.z },
        { x: _cameraDirection.x, y: _cameraDirection.y, z: _cameraDirection.z },
      );
      const obstruction = world.castRay(cameraRay, desiredDistance, true, undefined, undefined, undefined, b);
      const safeDistance = resolveCameraObstructionDistance(desiredDistance, obstruction?.timeOfImpact ?? null);
      _cam.copy(_look).addScaledVector(_cameraDirection, safeDistance);
      if (obstruction) state.camera.position.copy(_cam);
      else state.camera.position.lerp(_cam, 1 - Math.exp(-cameraProfile.smoothing * dt));
    }
    if (state.camera instanceof PerspectiveCamera) {
      const nextFov = resolveCameraFov(state.camera.fov, cameraProfile.fov, cameraProfile.smoothing, dt);
      if (Math.abs(state.camera.fov - nextFov) > 0.01) {
        state.camera.fov = nextFov;
        state.camera.updateProjectionMatrix();
      }
    }
    state.camera.lookAt(_look);
    sendAcc.current += dt;
    if (sendAcc.current >= 1 / CLIENT_SEND_HZ) {
      sendAcc.current = 0;
      sendState([t.x, t.y, t.z], facing.current, anim.current);
    }
  });

  return (
    <RigidBody ref={body} position={safeStart} colliders={false} lockRotations enabledRotations={[false, false, false]} linearDamping={0.1} canSleep={false} ccd>
      <CapsuleCollider args={[PLAYER_CAPSULE_HALF_HEIGHT, PLAYER_CAPSULE_RADIUS]} friction={0} />
      <group ref={visual} rotation-y={startYaw}>
        {PLAYER_MODEL_URL ? (
          <GLBAvatarWithFallback src={PLAYER_MODEL_URL} getMotion={() => anim.current}
            targetFeetY={-PLAYER_CAPSULE_HALF_EXTENT}
            fallback={<PlaceholderAvatar color="#c9b27c" getMotion={() => anim.current} />} />
        ) : <PlaceholderAvatar color="#c9b27c" getMotion={() => anim.current} />}
      </group>
    </RigidBody>
  );
}
