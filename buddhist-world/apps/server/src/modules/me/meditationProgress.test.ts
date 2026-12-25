import { describe, expect, it } from "vitest";
import { meditationProgressBody } from "./meditationProgress.js";

describe("meditationProgressBody", () => {
  it("accepts a valid paused or running timer snapshot", () => {
    expect(meditationProgressBody.parse({ minutes: 5, remainingMs: 120000, endAt: null, completed: false, completedSessions: 2, lastCompletedAt: null })).toMatchObject({ minutes: 5, remainingMs: 120000 });
    expect(meditationProgressBody.parse({ minutes: 10, remainingMs: 600000, endAt: 1890000000000, completed: false, completedSessions: 2, lastCompletedAt: null }).endAt).toBe(1890000000000);
  });
  it("rejects unsupported durations, excess time, malformed dates and unknown fields", () => {
    expect(meditationProgressBody.safeParse({ minutes: 7, remainingMs: 0, endAt: null, completed: false, completedSessions: 0, lastCompletedAt: null }).success).toBe(false);
    expect(meditationProgressBody.safeParse({ minutes: 5, remainingMs: 300001, endAt: null, completed: false, completedSessions: 0, lastCompletedAt: null }).success).toBe(false);
    expect(meditationProgressBody.safeParse({ minutes: 5, remainingMs: 0, endAt: null, completed: true, completedSessions: 0, lastCompletedAt: "yesterday" }).success).toBe(false);
    expect(meditationProgressBody.safeParse({ minutes: 5, remainingMs: 0, endAt: 1890000000000, completed: true, completedSessions: 0, lastCompletedAt: null }).success).toBe(false);
    expect(meditationProgressBody.safeParse({ minutes: 5, remainingMs: 0, endAt: null, completed: false, completedSessions: 0, lastCompletedAt: null, userId: "other" }).success).toBe(false);
  });
});