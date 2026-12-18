import { create } from "zustand";
import { capQuality, detectInitialQuality, type Quality, type QualityMode } from "../game/rendering/quality";

interface PersistedSettings {
  quality?: Quality;
  qualityMode?: QualityMode;
  audioVolume?: number;
  footstepVolume?: number;
  lookSensitivity?: number;
}
const STORAGE_KEY = "bw.player.settings.v1";
const clamp = (value: number, fallback: number) => Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : fallback;
const isQuality = (value: unknown): value is Quality => value === "ULTRA" || value === "HIGH" || value === "MEDIUM" || value === "LOW" || value === "MOBILE";
const isQualityMode = (value: unknown): value is QualityMode => value === "auto" || value === "manual";

function readSettings(): PersistedSettings {
  if (typeof window === "undefined") return {};
  try {
    const value = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "{}") as PersistedSettings;
    return value && typeof value === "object" ? value : {};
  } catch {
    return {};
  }
}
function persistSettings(value: PersistedSettings) {
  if (typeof window === "undefined") return;
  try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(value)); } catch { /* Storage may be unavailable. */ }
}
const saved = readSettings();
// Keep persisted/manual settings aligned with the same hardware ceiling as the renderer.
const maximumQuality = detectInitialQuality();
const initialQualityMode: QualityMode = isQualityMode(saved.qualityMode)
  ? saved.qualityMode
  : isQuality(saved.quality) ? "manual" : "auto";

interface SettingsState {
  quality: Quality;
  qualityMode: QualityMode;
  setQuality: (q: Quality) => void;
  setAdaptiveQuality: (q: Quality) => void;
  setQualityMode: (mode: QualityMode) => void;
  audioVolume: number;
  setAudioVolume: (volume: number) => void;
  footstepVolume: number;
  setFootstepVolume: (volume: number) => void;
  lookSensitivity: number;
  setLookSensitivity: (v: number) => void;
}

export const useSettings = create<SettingsState>()((set, get) => ({
  quality: initialQualityMode === "manual" && isQuality(saved.quality) ? capQuality(saved.quality, maximumQuality) : maximumQuality,
  qualityMode: initialQualityMode,
  setQuality: (quality) => {
    const boundedQuality = capQuality(quality, maximumQuality);
    set({ quality: boundedQuality, qualityMode: "manual" });
    const state = get();
    persistSettings({ quality: boundedQuality, qualityMode: "manual", audioVolume: state.audioVolume, footstepVolume: state.footstepVolume, lookSensitivity: state.lookSensitivity });
  },
  setAdaptiveQuality: (quality) => {
    if (get().qualityMode !== "auto") return;
    const boundedQuality = capQuality(quality, maximumQuality);
    set({ quality: boundedQuality });
    const state = get();
    persistSettings({ quality: boundedQuality, qualityMode: "auto", audioVolume: state.audioVolume, footstepVolume: state.footstepVolume, lookSensitivity: state.lookSensitivity });
  },
  setQualityMode: (qualityMode) => {
    const quality = qualityMode === "auto" ? maximumQuality : capQuality(get().quality, maximumQuality);
    set({ qualityMode, quality });
    const state = get();
    persistSettings({ quality, qualityMode, audioVolume: state.audioVolume, footstepVolume: state.footstepVolume, lookSensitivity: state.lookSensitivity });
  },
  audioVolume: typeof saved.audioVolume === "number" ? clamp(saved.audioVolume, 0.22) : 0.22,
  setAudioVolume: (volume) => {
    const audioVolume = clamp(volume, 0.22);
    set({ audioVolume });
    const state = get();
    persistSettings({ quality: state.quality, qualityMode: state.qualityMode, audioVolume, footstepVolume: state.footstepVolume, lookSensitivity: state.lookSensitivity });
  },
  footstepVolume: typeof saved.footstepVolume === "number" ? clamp(saved.footstepVolume, 0.32) : 0.32,
  setFootstepVolume: (volume) => {
    const footstepVolume = clamp(volume, 0.32);
    set({ footstepVolume });
    const state = get();
    persistSettings({ quality: state.quality, qualityMode: state.qualityMode, audioVolume: state.audioVolume, footstepVolume, lookSensitivity: state.lookSensitivity });
  },
  lookSensitivity: typeof saved.lookSensitivity === "number" && Number.isFinite(saved.lookSensitivity) ? Math.max(0.4, Math.min(2, saved.lookSensitivity)) : 1,
  setLookSensitivity: (value) => {
    const lookSensitivity = Number.isFinite(value) ? Math.max(0.4, Math.min(2, value)) : 1;
    set({ lookSensitivity });
    const state = get();
    persistSettings({ quality: state.quality, qualityMode: state.qualityMode, audioVolume: state.audioVolume, footstepVolume: state.footstepVolume, lookSensitivity });
  },
}));
