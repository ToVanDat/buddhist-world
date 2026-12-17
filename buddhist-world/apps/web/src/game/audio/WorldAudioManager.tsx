import { useEffect, useRef } from "react";
import { WorldAudioSession } from "./WorldAudioSession";
import { unlockWorldAudio } from "./worldAudio";

export interface WorldAudioManagerProps {
  src?: string;
  volume?: number;
  enabled?: boolean;
  onActivateReady?: (activate: (() => void) | null) => void;
}

/**
 * Optional world ambience adapter. It never attempts autoplay before a user
 * gesture and pauses/resumes with page visibility. No bundled audio is assumed.
 */
export function WorldAudioManager({ src, volume = 0.22, enabled = true, onActivateReady }: WorldAudioManagerProps) {
  const sessionRef = useRef<WorldAudioSession | null>(null);
  const enabledRef = useRef(enabled);
  const onActivateReadyRef = useRef(onActivateReady);
  enabledRef.current = enabled;
  onActivateReadyRef.current = onActivateReady;
  useEffect(() => {
    const source = src?.trim();
    const audio = source && typeof Audio !== "undefined" ? new Audio(source) : null;
    if (audio) audio.preload = "none";
    const session = audio ? new WorldAudioSession(audio, volume) : null;
    if (session) sessionRef.current = session;
    // Unlock Web Audio directly inside the browser's trusted gesture, even when no
    // continuous ambience track is configured. Server-confirmed 3D cues can then play.
    const activate = () => {
      unlockWorldAudio();
      if (session) void session.activate();
    };
    onActivateReadyRef.current?.(activate);
    const activateWhenEnabled = () => {
      if (enabledRef.current) activate();
    };
    const visibility = () => {
      if (session) void session.setVisible(enabledRef.current && document.visibilityState === "visible");
    };

    window.addEventListener("pointerdown", activateWhenEnabled);
    window.addEventListener("keydown", activateWhenEnabled);
    document.addEventListener("visibilitychange", visibility);
    visibility();

    return () => {
      window.removeEventListener("pointerdown", activateWhenEnabled);
      window.removeEventListener("keydown", activateWhenEnabled);
      document.removeEventListener("visibilitychange", visibility);
      onActivateReadyRef.current?.(null);
      session?.dispose();
      if (sessionRef.current === session) sessionRef.current = null;
    };
  }, [src]);

  useEffect(() => {
    if (sessionRef.current) {
      void sessionRef.current.setVisible(enabled && document.visibilityState === "visible");
    }
  }, [enabled]);

  useEffect(() => {
    sessionRef.current?.setVolume(volume);
  }, [volume]);

  return null;
}
