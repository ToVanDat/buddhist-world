import { describe, expect, it } from "vitest";
import { InteractionResponseFence, shouldApplyInteractionResult } from "./InteractionResponseFence";

describe("InteractionResponseFence", () => {
  it("applies NPC B response first and rejects delayed NPC A response", () => {
    const fence = new InteractionResponseFence();
    fence.begin("request-a", "npc-a");
    fence.begin("request-b", "npc-b");

    expect(shouldApplyInteractionResult(fence, {
      kind: "npc", requestId: "request-b", targetId: "npc-b",
    })).toBe(true);
    expect(shouldApplyInteractionResult(fence, {
      kind: "npc", requestId: "request-a", targetId: "npc-a",
    })).toBe(false);
  });


  it("rejects stale prop responses after a newer interaction request", () => {
    const fence = new InteractionResponseFence();
    fence.begin("prop-a", "temple_bell");
    fence.begin("npc-b", "monk_guide");

    expect(shouldApplyInteractionResult(fence, {
      kind: "bell", requestId: "prop-a", targetId: "temple_bell",
    })).toBe(false);
    expect(fence.isCurrent("npc-b", "monk_guide")).toBe(true);
    expect(shouldApplyInteractionResult(fence, {
      kind: "npc", requestId: "npc-b", targetId: "monk_guide",
    })).toBe(true);
  });

  it("rejects a delayed response from NPC A after requesting NPC B", () => {
    const fence = new InteractionResponseFence();
    fence.begin("request-a", "npc-a");
    fence.begin("request-b", "npc-b");

    expect(fence.consume("request-a", "npc-a")).toBe(false);
    expect(fence.consume("request-b", "npc-b")).toBe(true);
  });

  it("accepts only the matching response and rejects duplicates", () => {
    const fence = new InteractionResponseFence();
    fence.begin("request-b", "npc-b");

    expect(fence.consume("request-b", "npc-a")).toBe(false);
    expect(fence.consume("request-b", "npc-b")).toBe(true);
    expect(fence.consume("request-b", "npc-b")).toBe(false);
  });

  it("checks a matching response without consuming its pending request", () => {
    const fence = new InteractionResponseFence();
    fence.begin("request-a", "npc-a");

    expect(fence.isCurrent("request-a", "npc-a")).toBe(true);
    expect(fence.isCurrent("stale", "npc-a")).toBe(false);
    expect(fence.consume("request-a", "npc-a")).toBe(true);
  });

  it("allows a new request to the same NPC", () => {
    const fence = new InteractionResponseFence();
    fence.begin("first", "npc-a");
    expect(fence.consume("first", "npc-a")).toBe(true);

    fence.begin("second", "npc-a");
    expect(fence.consume("second", "npc-a")).toBe(true);
  });

  it("rejects a stale interaction error after a newer NPC request", () => {
    const fence = new InteractionResponseFence();
    fence.begin("request-a", "npc-a");
    fence.begin("request-b", "npc-b");

    expect(fence.consume("request-a", "npc-a")).toBe(false);
    expect(fence.consume("request-b", "npc-b")).toBe(true);
  });

  it("clears pending work when the world context changes", () => {
    const fence = new InteractionResponseFence();
    fence.begin("request-a", "npc-a");
    fence.clear();

    expect(fence.consume("request-a", "npc-a")).toBe(false);
  });
});
