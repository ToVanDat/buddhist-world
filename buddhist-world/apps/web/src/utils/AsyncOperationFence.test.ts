import { describe, expect, it } from "vitest";
import { AsyncOperationFence } from "./AsyncOperationFence";
import { AsyncMutationGate } from "./AsyncMutationGate";

describe("AsyncOperationFence", () => {
  it("invalidates an older NPC request after switching context", () => {
    const fence = new AsyncOperationFence();
    const oldNpcRequest = fence.begin();
    const newNpcRequest = fence.begin();
    expect(fence.isCurrent(oldNpcRequest)).toBe(false);
    expect(fence.isCurrent(newNpcRequest)).toBe(true);
  });

  it("does not let cleanup from an old view invalidate its replacement", () => {
    const fence = new AsyncOperationFence();
    const oldView = fence.begin();
    const newView = fence.begin();
    fence.invalidate(oldView);
    expect(fence.isCurrent(newView)).toBe(true);
  });

  it("invalidates pending work when its view unmounts", () => {
    const fence = new AsyncOperationFence();
    const pending = fence.begin();
    fence.invalidate(pending);
    expect(fence.isCurrent(pending)).toBe(false);
  });
});


describe("AsyncMutationGate", () => {
  it("allows only one journal mutation at a time across action types", () => {
    const gate = new AsyncMutationGate();
    expect(gate.tryAcquire()).toBe(true);
    expect(gate.tryAcquire()).toBe(false);
    gate.release();
    expect(gate.tryAcquire()).toBe(true);
  });

  it("does not become unlocked when release is called more than once", () => {
    const gate = new AsyncMutationGate();
    expect(gate.tryAcquire()).toBe(true);
    gate.release();
    gate.release();
    expect(gate.tryAcquire()).toBe(true);
  });

  it("releases an account's stale lease without unlocking a newer mutation", () => {
    const gate = new AsyncMutationGate();
    const oldAccountLease = gate.tryAcquireLease();
    expect(oldAccountLease).not.toBeNull();

    gate.release(oldAccountLease!);
    const newAccountLease = gate.tryAcquireLease();
    expect(newAccountLease).not.toBeNull();

    gate.release(oldAccountLease!);
    expect(gate.tryAcquireLease()).toBeNull();

    gate.release(newAccountLease!);
    expect(gate.tryAcquireLease()).not.toBeNull();
  });
});
