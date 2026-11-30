import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { usePerformance } from "../../stores/performance";
import { FrameTimeWindow, summarizeFrameTimes } from "./performanceMetrics";

/** DEV-only rolling renderer telemetry. Values are diagnostics, not GPU benchmark claims. */
export function PerformanceProbe() {
  const gl = useThree((state) => state.gl);
  const setSnapshot = usePerformance((state) => state.setSnapshot);
  const sample = useRef({ elapsed: 0, frames: 0 });
  const frameTimes = useRef(new FrameTimeWindow(180));
  const peakRender = useRef({ calls: 0, triangles: 0 });

  // Three.js normally resets renderer.info at the end of each render call.
  // Disable that behavior so the probe can collect the complete frame (including
  // shadow and post-processing passes), then reset once at the next frame boundary.
  useEffect(() => {
    const previousAutoReset = gl.info.autoReset;
    gl.info.autoReset = false;
    return () => {
      gl.info.autoReset = previousAutoReset;
      gl.info.reset();
    };
  }, [gl]);

  useFrame((_, delta) => {
    peakRender.current.calls = Math.max(peakRender.current.calls, gl.info.render.calls);
    peakRender.current.triangles = Math.max(peakRender.current.triangles, gl.info.render.triangles);
    gl.info.reset();

    sample.current.elapsed += delta;
    sample.current.frames += 1;
    frameTimes.current.push(delta * 1000);
    if (sample.current.elapsed < 1) return;

    const elapsed = sample.current.elapsed;
    const frames = sample.current.frames;
    const metrics = summarizeFrameTimes(frameTimes.current.snapshot());
    setSnapshot({
      fps: Math.round(frames / elapsed),
      frameMs: Math.round(metrics.averageMs * 10) / 10,
      frameP95Ms: Math.round(metrics.p95Ms * 10) / 10,
      frameP99Ms: Math.round(metrics.p99Ms * 10) / 10,
      maxFrameMs: Math.round(metrics.maxMs * 10) / 10,
      overBudgetFrames: metrics.overBudgetFrames,
      hitchFrames: metrics.hitchFrames,
      // Peak across the sampling window is more useful for spotting camera/movement spikes
      // than a single arbitrary frame sampled once per second.
      drawCalls: peakRender.current.calls,
      triangles: peakRender.current.triangles,
      geometries: gl.info.memory.geometries,
      textures: gl.info.memory.textures,
      programs: gl.info.programs?.length ?? 0,
      sampleCount: frameTimes.current.snapshot().length,
    });
    peakRender.current = { calls: 0, triangles: 0 };
    sample.current = { elapsed: 0, frames: 0 };
  });

  return null;
}
