import type { Vec3 } from "@bw/shared";
import { createAudioNodeRelease } from "./audioNodeLifecycle";

type WorldCue = "bell" | "incense" | "buddha" | "altar" | "npc";
export interface WorldAudioSpatial {
  source: Vec3;
  listener: Vec3;
}

let audioContext: AudioContext | null = null;
let bellBufferPromise: Promise<AudioBuffer | null> | null = null;

function loadTempleBell(context: AudioContext): Promise<AudioBuffer | null> {
  bellBufferPromise ??= fetch("/assets/audio/Temple%20chanting%20interior.mp3")
    .then((response) => {
      if (!response.ok) throw new Error("Temple bell audio could not be loaded.");
      return response.arrayBuffer();
    })
    .then((bytes) => context.decodeAudioData(bytes))
    .catch(() => null);
  return bellBufferPromise;
}

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined" || typeof AudioContext === "undefined") return null;
  audioContext ??= new AudioContext();
  return audioContext;
}

/** Call directly from a user gesture so browsers allow later server-confirmed cues. */
export function unlockWorldAudio(): void {
  const context = getAudioContext();
  if (context?.state === "suspended") void context.resume().catch(() => {});
}

function makeSpatialOutput(context: AudioContext, spatial?: WorldAudioSpatial): AudioNode {
  if (!spatial) return context.destination;
  const listener = context.listener;
  listener.positionX.setValueAtTime(spatial.listener[0], context.currentTime);
  listener.positionY.setValueAtTime(spatial.listener[1], context.currentTime);
  listener.positionZ.setValueAtTime(spatial.listener[2], context.currentTime);
  const panner = context.createPanner();
  panner.panningModel = "HRTF";
  panner.distanceModel = "inverse";
  panner.refDistance = 2.5;
  panner.maxDistance = 55;
  panner.rolloffFactor = 1.35;
  panner.positionX.setValueAtTime(spatial.source[0], context.currentTime);
  panner.positionY.setValueAtTime(spatial.source[1], context.currentTime);
  panner.positionZ.setValueAtTime(spatial.source[2], context.currentTime);
  panner.connect(context.destination);
  return panner;
}

/** Designed synthesized cues. Bell partials are an interim approximation, not a field recording. */
export function playWorldCue(kind: string, spatial?: WorldAudioSpatial, volume = 0.22): void {
  const context = getAudioContext();
  if (!context || context.state !== "running") return;
  const masterVolume = Math.max(0, Math.min(1, Number.isFinite(volume) ? volume : 0.22));
  if (masterVolume <= 0) return;
  const now = context.currentTime;
  if (kind === "bell") {
    void loadTempleBell(context).then((buffer) => {
      if (context.state !== "running") return;
      if (!buffer) {
        // Keep the synthesized cue as a fallback if the bundled recording cannot load.
        const output = makeSpatialOutput(context, spatial);
        const partials = [
          { ratio: 1.0, gain: 0.052, decay: 7.8 },
          { ratio: 2.01, gain: 0.026, decay: 6.2 },
          { ratio: 2.74, gain: 0.016, decay: 5.3 },
          { ratio: 3.98, gain: 0.010, decay: 4.4 },
          { ratio: 5.42, gain: 0.006, decay: 3.6 },
          { ratio: 6.83, gain: 0.0035, decay: 2.9 },
        ];
        const releaseOutput = spatial ? createAudioNodeRelease(output, partials.length) : null;
        for (const partial of partials) {
          const oscillator = context.createOscillator();
          if (releaseOutput) oscillator.onended = () => releaseOutput();
          const gain = context.createGain();
          oscillator.type = "sine";
          gain.gain.setValueAtTime(0.0001, context.currentTime);
          oscillator.frequency.setValueAtTime(108 * partial.ratio, context.currentTime);
          gain.gain.exponentialRampToValueAtTime(partial.gain * masterVolume, context.currentTime + 0.012);
          gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + partial.decay);
          oscillator.connect(gain);
          gain.connect(output);
          oscillator.start(context.currentTime);
          oscillator.stop(context.currentTime + partial.decay + 0.04);
        }
        return;
      }
      const source = context.createBufferSource();
      const gain = context.createGain();
      const output = makeSpatialOutput(context, spatial);
      const releaseOutput = spatial ? createAudioNodeRelease(output, 1) : null;
      source.buffer = buffer;
      gain.gain.setValueAtTime(0.72 * masterVolume, context.currentTime);
      if (releaseOutput) source.onended = () => releaseOutput();
      source.connect(gain);
      gain.connect(output);
      source.start();
    });
    return;
  }

  const tones: Record<Exclude<WorldCue, "bell">, { frequencies: number[]; duration: number; volume: number }> = {
    incense: { frequencies: [659.25, 987.77], duration: 0.75, volume: 0.018 },
    buddha: { frequencies: [392, 587.33], duration: 1.1, volume: 0.014 },
    altar: { frequencies: [440, 659.25], duration: 0.8, volume: 0.016 },
    npc: { frequencies: [587.33, 783.99], duration: 0.32, volume: 0.012 },
  };
  const cue = tones[kind as Exclude<WorldCue, "bell">];
  if (!cue) return;
  const output = makeSpatialOutput(context, spatial);
  const releaseOutput = spatial ? createAudioNodeRelease(output, cue.frequencies.length) : null;
  cue.frequencies.forEach((frequency, index) => {
    const oscillator = context.createOscillator();
    if (releaseOutput) oscillator.onended = () => releaseOutput();
    const gain = context.createGain();
    oscillator.type = "triangle";
    oscillator.frequency.setValueAtTime(frequency, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime((cue.volume * masterVolume) / (index + 1), now + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + cue.duration);
    oscillator.connect(gain);
    gain.connect(output);
    oscillator.start(now);
    oscillator.stop(now + cue.duration + 0.03);
  });
}
