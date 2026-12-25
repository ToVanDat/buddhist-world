import { afterEach, describe, expect, it, vi } from "vitest";
import { bindOrbit, input, isGameplayInputBlocked, resetGameplayInput, setGameplayInputBlocked } from "./input";

afterEach(() => {
  setGameplayInputBlocked(false);
  resetGameplayInput();
  vi.unstubAllGlobals();
});

describe("gameplay input lock", () => {
  it("clears every active movement and action input when a modal takes control", () => {
    input.keyX = 1; input.keyZ = -1; input.joyX = 0.5; input.joyZ = 0.75;
    input.keySprint = true; input.touchSprint = true;
    input.jumpQueued = true; input.interactQueued = true;

    setGameplayInputBlocked(true);

    expect(isGameplayInputBlocked()).toBe(true);
    expect(input.keyX).toBe(0); expect(input.keyZ).toBe(0);
    expect(input.joyX).toBe(0); expect(input.joyZ).toBe(0);
    expect(input.keySprint).toBe(false); expect(input.touchSprint).toBe(false);
    expect(input.jumpQueued).toBe(false); expect(input.interactQueued).toBe(false);
  });

  it("allows gameplay input after the blocking surface releases focus", () => {
    setGameplayInputBlocked(true);
    setGameplayInputBlocked(false);
    expect(isGameplayInputBlocked()).toBe(false);
  });

  it("keeps gameplay blocked until every independent UI layer releases its lock", () => {
    setGameplayInputBlocked(true, "app-shell");
    setGameplayInputBlocked(true, "hud-overlay");

    setGameplayInputBlocked(false, "app-shell");
    expect(isGameplayInputBlocked()).toBe(true);

    setGameplayInputBlocked(false, "hud-overlay");
    expect(isGameplayInputBlocked()).toBe(false);
  });

  it("does not let an unrelated UI layer release another layer's lock", () => {
    setGameplayInputBlocked(true, "map");
    setGameplayInputBlocked(false, "settings");
    expect(isGameplayInputBlocked()).toBe(true);
    setGameplayInputBlocked(false, "map");
    expect(isGameplayInputBlocked()).toBe(false);
  });

  it("clears held movement, sprint and queued actions on page interruption", () => {
    input.keyX = 1; input.keyZ = -1; input.joyX = 0.5; input.joyZ = -0.75;
    input.keySprint = true; input.touchSprint = true;
    input.jumpQueued = true; input.interactQueued = true;

    resetGameplayInput();

    expect(input).toMatchObject({
      keyX: 0, keyZ: 0, joyX: 0, joyZ: 0,
      keySprint: false, touchSprint: false, jumpQueued: false, interactQueued: false,
    });
  });
});

describe("camera orbit interruption handling", () => {
  it("releases an active camera drag when the browser window loses focus", () => {
    vi.stubGlobal("window", new EventTarget());
    vi.stubGlobal("document", Object.assign(new EventTarget(), { visibilityState: "visible" }));
    const element = Object.assign(new EventTarget(), { closest: vi.fn(() => null) }) as unknown as HTMLElement;
    const setPointerCapture = vi.fn();
    const hasPointerCapture = vi.fn(() => true);
    const releasePointerCapture = vi.fn();
    Object.defineProperties(element, {
      setPointerCapture: { value: setPointerCapture },
      hasPointerCapture: { value: hasPointerCapture },
      releasePointerCapture: { value: releasePointerCapture },
    });
    const initialYaw = input.yaw;
    const initialPitch = input.pitch;
    const cleanup = bindOrbit(element, () => 1);
    const dispatchPointer = (type: string, pointerId: number, clientX: number, clientY: number) => {
      const event = new Event(type, { bubbles: true });
      Object.defineProperties(event, {
        pointerId: { value: pointerId },
        clientX: { value: clientX },
        clientY: { value: clientY },
      });
      element.dispatchEvent(event);
    };

    dispatchPointer("pointerdown", 7, 10, 10);
    expect(setPointerCapture).toHaveBeenCalledWith(7);
    window.dispatchEvent(new Event("blur"));
    dispatchPointer("pointermove", 7, 90, 90);

    expect(releasePointerCapture).toHaveBeenCalledWith(7);
    expect(input.yaw).toBe(initialYaw);
    expect(input.pitch).toBe(initialPitch);
    cleanup();
  });

  it("releases an active camera drag when the orbit controller unmounts", () => {
    vi.stubGlobal("window", new EventTarget());
    vi.stubGlobal("document", Object.assign(new EventTarget(), { visibilityState: "visible" }));
    const element = Object.assign(new EventTarget(), { closest: vi.fn(() => null) }) as unknown as HTMLElement;
    const releasePointerCapture = vi.fn();
    Object.defineProperties(element, {
      setPointerCapture: { value: vi.fn() },
      hasPointerCapture: { value: vi.fn(() => true) },
      releasePointerCapture: { value: releasePointerCapture },
    });
    const cleanup = bindOrbit(element, () => 1);
    const down = new Event("pointerdown", { bubbles: true });
    Object.defineProperties(down, {
      pointerId: { value: 11 }, clientX: { value: 0 }, clientY: { value: 0 },
    });
    element.dispatchEvent(down);

    cleanup();

    expect(releasePointerCapture).toHaveBeenCalledWith(11);
  });
});
