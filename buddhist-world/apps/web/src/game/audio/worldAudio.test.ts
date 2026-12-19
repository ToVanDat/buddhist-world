import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resolveAudioEnvelope } from "./worldAudio";

function createAudioContextMock() {
  const destination = {};
  const position = () => ({ setValueAtTime: vi.fn() });
  const panner = {
    panningModel: "",
    distanceModel: "",
    refDistance: 0,
    maxDistance: 0,
    rolloffFactor: 0,
    positionX: position(),
    positionY: position(),
    positionZ: position(),
    connect: vi.fn(),
  };
  const oscillator = {
    type: "",
    frequency: { setValueAtTime: vi.fn() },
    connect: vi.fn(),
    start: vi.fn(),
    stop: vi.fn(),
  };
  const gain = {
    gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
    connect: vi.fn(),
  };
  const bufferSource = {
    buffer: null as AudioBuffer | null,
    onended: null as (() => void) | null,
    connect: vi.fn(),
    start: vi.fn(),
  };
  const decodedBuffer = { duration: 4 } as AudioBuffer;
  const context = {
    state: "running",
    currentTime: 0,
    destination,
    listener: { positionX: position(), positionY: position(), positionZ: position() },
    createPanner: vi.fn(() => panner),
    createOscillator: vi.fn(() => oscillator),
    createGain: vi.fn(() => gain),
    createBufferSource: vi.fn(() => bufferSource),
    decodeAudioData: vi.fn(async () => decodedBuffer),
  };
  return { context, destination, panner, oscillator, gain, bufferSource, decodedBuffer };
}

describe("looping audio envelope", () => {
  it("fades toward the target without an abrupt volume step", () => {
    const first = resolveAudioEnvelope(0, 0.32, 1 / 60);
    const second = resolveAudioEnvelope(first, 0.32, 1 / 60);
    expect(first).toBeGreaterThan(0);
    expect(first).toBeLessThan(0.32);
    expect(second).toBeGreaterThan(first);
    expect(second).toBeLessThan(0.32);
  });

  it("fades out and clamps invalid values and long frame stalls", () => {
    const faded = resolveAudioEnvelope(0.32, 0, 1 / 30);
    expect(faded).toBeGreaterThan(0);
    expect(faded).toBeLessThan(0.32);
    expect(resolveAudioEnvelope(Number.NaN, 2, 1)).toBeCloseTo(1 - Math.exp(-1.2));
    expect(resolveAudioEnvelope(0.5, 0, Number.NaN)).toBe(0.5);
  });
});

describe("world interaction audio spatialization", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("routes non-bell interaction cues through a 3D panner when positions are known", async () => {
    const mock = createAudioContextMock();
    vi.stubGlobal("window", {});
    vi.stubGlobal("AudioContext", class {
      state = mock.context.state;
      currentTime = mock.context.currentTime;
      destination = mock.context.destination;
      listener = mock.context.listener as unknown as AudioListener;
      createPanner = mock.context.createPanner;
      createOscillator = mock.context.createOscillator;
      createGain = mock.context.createGain;
      createBufferSource = mock.context.createBufferSource;
      decodeAudioData = mock.context.decodeAudioData;
    });
    const { playWorldCue } = await import("./worldAudio");

    playWorldCue("incense", { source: [8, 1, -3], listener: [2, 0, 4] });

    expect(mock.context.createPanner).toHaveBeenCalledTimes(1);
    expect(mock.panner.positionX.setValueAtTime).toHaveBeenCalledWith(8, 0);
    expect(mock.panner.positionY.setValueAtTime).toHaveBeenCalledWith(1, 0);
    expect(mock.panner.positionZ.setValueAtTime).toHaveBeenCalledWith(-3, 0);
    expect(mock.context.listener.positionX.setValueAtTime).toHaveBeenCalledWith(2, 0);
    expect(mock.gain.connect).toHaveBeenCalledWith(mock.panner);
    expect(mock.panner.connect).toHaveBeenCalledWith(mock.destination);
  });

  it("does not mistake temple chanting ambience for a bell recording", async () => {
    const mock = createAudioContextMock();
    vi.stubGlobal("window", {});
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("AudioContext", class {
      state = mock.context.state;
      currentTime = mock.context.currentTime;
      destination = mock.context.destination;
      listener = mock.context.listener as unknown as AudioListener;
      createPanner = mock.context.createPanner;
      createOscillator = mock.context.createOscillator;
      createGain = mock.context.createGain;
      createBufferSource = mock.context.createBufferSource;
      decodeAudioData = mock.context.decodeAudioData;
    });
    const { playWorldCue } = await import("./worldAudio");

    playWorldCue("bell", { source: [8, 1, -3], listener: [2, 0, 4] }, 0.5);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(mock.context.createOscillator).toHaveBeenCalledTimes(6);
    expect(mock.panner.positionX.setValueAtTime).toHaveBeenCalledWith(8, 0);
    expect(mock.gain.connect).toHaveBeenCalledWith(mock.panner);
    expect(mock.panner.connect).toHaveBeenCalledWith(mock.destination);
  });

  it("keeps cues non-spatial when a world position is unavailable", async () => {
    const mock = createAudioContextMock();
    vi.stubGlobal("window", {});
    vi.stubGlobal("AudioContext", class {
      state = mock.context.state;
      currentTime = mock.context.currentTime;
      destination = mock.context.destination;
      listener = mock.context.listener as unknown as AudioListener;
      createPanner = mock.context.createPanner;
      createOscillator = mock.context.createOscillator;
      createGain = mock.context.createGain;
    });
    const { playWorldCue } = await import("./worldAudio");

    playWorldCue("npc");

    expect(mock.context.createPanner).not.toHaveBeenCalled();
    expect(mock.gain.connect).toHaveBeenCalledWith(mock.destination);
  });
});
