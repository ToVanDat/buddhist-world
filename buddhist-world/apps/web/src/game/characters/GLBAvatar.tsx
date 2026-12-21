import { Component, Suspense, useEffect, useMemo, useRef, type ReactNode } from "react";
import { useFrame } from "@react-three/fiber";
import { useGLTFWithLease } from "../world/gltfCache";
import {
  AnimationMixer,
  Box3,
  LoopOnce,
  LoopRepeat,
  type AnimationAction,
  type AnimationClip,
} from "three";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import type { AvatarMotion } from "./PlaceholderAvatar";
import { CHARACTER_ANIMATION_CONTRACT, matchesAnimationAlias } from "@bw/shared";

/** Runtime motion names shared by the player and scheduled NPC actors. */
export const PLAYER_REQUIRED_MOTIONS = Object.keys(CHARACTER_ANIMATION_CONTRACT.player) as AvatarMotion[];
export const NPC_REQUIRED_MOTIONS = Object.keys(CHARACTER_ANIMATION_CONTRACT.npc) as AvatarMotion[];

export const CHARACTER_CLIP_ALIASES: Record<AvatarMotion, readonly string[]> = {
  ...CHARACTER_ANIMATION_CONTRACT.player,
  ...CHARACTER_ANIMATION_CONTRACT.npc,
  meditate: ["meditate", "rest", "pray", "idle"],
  prostrate: ["prostrate", "kowtow", "fullprostration", "bow", "pray", "idle"],
  incense: ["incense", "offer", "offering", "work", "idle"],
  ringBell: ["ringBell", "ringbell", "bell", "strike", "work", "idle"],
};

const FALLBACKS: Record<AvatarMotion, readonly AvatarMotion[]> = {
  idle: ["idle", "walk", "run", "jump"],
  walk: ["walk", "idle"],
  run: ["run", "walk", "idle"],
  jump: ["jump", "idle"],
  talk: ["talk", "idle"],
  pray: ["pray", "idle"],
  work: ["work", "idle"],
  rest: ["rest", "idle"],
  meditate: ["meditate", "rest", "pray", "idle"],
  prostrate: ["prostrate", "pray", "talk", "idle"],
  incense: ["incense", "work", "pray", "idle"],
  ringBell: ["ringBell", "work", "pray", "idle"],
};

/** glTF clip names may be prefixed by Blender armature/action names; compare tokens, not substrings. */
function matchesMotionClip(clip: AnimationClip, motion: AvatarMotion): boolean {
  return matchesAnimationAlias(clip.name, CHARACTER_CLIP_ALIASES[motion]);
}

const ONE_SHOT_ACTION_ALIASES: Partial<Record<AvatarMotion, readonly string[]>> = {
  prostrate: ["prostrate", "kowtow", "fullprostration", "bow"],
  incense: ["incense", "offer", "offering"],
  ringBell: ["ringBell", "ringbell", "bellstrike", "bellring", "strikebell", "bell", "strike"],
};

/** Return only a dedicated ritual clip; generic pray/work/idle fallbacks must keep looping. */
export function findOneShotMotionClip(
  clips: readonly AnimationClip[],
  motion: AvatarMotion,
): AnimationClip | undefined {
  const aliases = ONE_SHOT_ACTION_ALIASES[motion];
  if (!aliases) return undefined;
  return clips.find((clip) => clip.tracks.length > 0 && matchesAnimationAlias(clip.name, aliases));
}

/** Clamp mixer time steps after tab suspension or a dropped frame. */
export function resolveAnimationDelta(deltaSeconds: number): number {
  return Number.isFinite(deltaSeconds) ? Math.max(0, Math.min(deltaSeconds, 0.05)) : 0;
}

/** Place a model's measured lowest point on the requested local-space foot plane. */
export function resolveAvatarGroundOffset(modelBottomY: number, targetFeetY: number): number {
  return Number.isFinite(modelBottomY) && Number.isFinite(targetFeetY)
    ? targetFeetY - modelBottomY
    : 0;
}

/** Find a clip explicitly authored for one motion, without runtime fallback. */
export function findDirectMotionClip(
  clips: readonly AnimationClip[],
  motion: AvatarMotion,
): AnimationClip | undefined {
  return clips.find((clip) => clip.tracks.length > 0 && matchesMotionClip(clip, motion));
}

/** Runtime resolver: use the authored motion first, then a safe fallback clip. */
export function findMotionClip(
  clips: readonly AnimationClip[],
  motion: AvatarMotion,
): AnimationClip | undefined {
  for (const fallback of FALLBACKS[motion]) {
    const clip = findDirectMotionClip(clips, fallback);
    if (clip) return clip;
  }
  return undefined;
}

/** Check the distinct Blender/GLB clip contract used by player and NPC validators. */
export function findMissingCharacterMotions(
  clips: readonly AnimationClip[],
  profile: "player" | "npc",
): AvatarMotion[] {
  const required: readonly AvatarMotion[] = profile === "npc" ? NPC_REQUIRED_MOTIONS : PLAYER_REQUIRED_MOTIONS;
  return required.filter((motion) => !findDirectMotionClip(clips, motion));
}

/**
 * GLB character renderer using Three.js AnimationMixer.
 * A fresh SkeletonUtils clone is created per player so remote characters never share a skeleton.
 */
export function GLBAvatar({
  src,
  getMotion,
  targetFeetY = 0,
}: {
  src: string;
  getMotion: () => AvatarMotion;
  targetFeetY?: number;
}) {
  const { scene, animations } = useGLTFWithLease(src);
  const model = useMemo(() => clone(scene), [scene]);
  const groundOffsetY = useMemo(() => {
    model.updateMatrixWorld(true);
    const bounds = new Box3().setFromObject(model, true);
    return resolveAvatarGroundOffset(bounds.min.y, targetFeetY);
  }, [model, targetFeetY]);
  const mixer = useMemo(() => new AnimationMixer(model), [model]);
  const activeAction = useRef<AnimationAction | null>(null);
  const activeClip = useRef<AnimationClip | null>(null);
  const activeLoopOnce = useRef(false);

  useFrame((_, dt) => {
    const motion = getMotion();
    const oneShotClip = findOneShotMotionClip(animations, motion);
    const clip = oneShotClip ?? findMotionClip(animations, motion) ?? null;
    // A missing dedicated jump/ritual clip must not turn an idle/work fallback into a frozen pose.
    const loopOnce = motion === "jump"
      ? Boolean(findDirectMotionClip(animations, "jump"))
      : Boolean(oneShotClip);

    if (clip !== activeClip.current || loopOnce !== activeLoopOnce.current) {
      const next = clip ? mixer.clipAction(clip) : null;
      if (next) {
        next.reset();
        next.enabled = true;
        next.setEffectiveWeight(1);
        next.setEffectiveTimeScale(1);
        next.setLoop(loopOnce ? LoopOnce : LoopRepeat, loopOnce ? 1 : Infinity);
        next.clampWhenFinished = loopOnce;
        next.fadeIn(0.2).play();
      }
      activeAction.current?.fadeOut(0.2);
      activeAction.current = next;
      activeClip.current = clip;
      activeLoopOnce.current = loopOnce;
    }

    mixer.update(resolveAnimationDelta(dt));
  });

  useEffect(() => () => {
    mixer.stopAllAction();
    mixer.uncacheRoot(model);
    activeAction.current = null;
    activeClip.current = null;
    activeLoopOnce.current = false;
  }, [mixer, model]);

  return (
    <group position-y={groundOffsetY}>
      <primitive object={model} />
    </group>
  );
}

type AvatarBoundaryProps = { fallback: ReactNode; children: ReactNode; resetKey: string };

/** A broken or not-yet-downloaded optional GLB must not take down the whole game canvas. */
class AvatarAssetErrorBoundary extends Component<AvatarBoundaryProps, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidUpdate(previousProps: AvatarBoundaryProps) {
    // A failed URL must not permanently disable a replacement model. Reset only
    // when the asset identity changes, not on ordinary parent renders.
    if (this.state.failed && previousProps.resetKey !== this.props.resetKey) {
      this.setState({ failed: false });
    }
  }

  override render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/** Suspense + error fallback wrapper for optional player/NPC character GLBs. */
export function GLBAvatarWithFallback({
  src,
  getMotion,
  fallback,
  targetFeetY = 0,
}: {
  src: string;
  getMotion: () => AvatarMotion;
  fallback: ReactNode;
  targetFeetY?: number;
}) {
  return (
    <AvatarAssetErrorBoundary fallback={fallback} resetKey={src}>
      <Suspense fallback={fallback}>
        <GLBAvatar src={src} getMotion={getMotion} targetFeetY={targetFeetY} />
      </Suspense>
    </AvatarAssetErrorBoundary>
  );
}
