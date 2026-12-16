import { useEffect, useRef } from "react";
import { WorldAudioSession } from "./WorldAudioSession";
import { unlockWorldAudio } from "./worldAudio";

export interface WorldAudioManagerProps {
  src?: string;
  volume?: number;
}

/**
 * Optional world ambience adapter. It never attempts autoplay before a user
 * gesture and pauses/resumes with page visibility. No bundled audio is assumed.
 */
export function WorldAudioManager({ src, volume = 0.22 }: WorldAudioManagerProps) {
  const sessionRef = useRef<WorldAudioSession | null>(null);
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
    const visibility = () => {
      if (session) void session.setVisible(document.visibilityState === "visible");
    };

    window.addEventListener("pointerdown", activate);
    window.addEventListener("keydown", activate);
    document.addEventListener("visibilitychange", visibility);
    visibility();

    return () => {
      window.removeEventListener("pointerdown", activate);
      window.removeEventListener("keydown", activate);
      document.removeEventListener("visibilitychange", visibility);
      session?.dispose();
      if (sessionRef.current === session) sessionRef.current = null;
    };
  }, [src]);

  useEffect(() => {
    sessionRef.current?.setVolume(volume);
  }, [volume]);

  return null;
}
