import { describe, expect, it } from "vitest";
import { LandmarkSmoother } from "./smooth.ts";

/**
 * Smoothing contract, measured at 30 fps (one sample every 1000/30 ms).
 *
 * Filter: time-based exponential moving average with time constant τ = 50 ms.
 * Jitter: root-mean-square error against a still landmark must stay under
 * 0.02 (normalized image units) for Gaussian noise with σ = 0.03. On this
 * fixture the unsmoothed noise is about 0.031 RMS, so the bound only passes
 * if the filter actually settles the point.
 * Lag: N = 4 frames. After a step of 0.5, the smoothed value is within 0.05
 * (10% of the step) by the fourth frame.
 */
const FRAME_MS = 1000 / 30;
const NOISE_SIGMA = 0.03;
const JITTER_RMS_THRESHOLD = 0.02;
const LAG_FRAMES = 4;
const STEP_TOLERANCE = 0.05;

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(rand: () => number): number {
  const u1 = Math.max(rand(), 1e-12);
  const u2 = rand();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

function rms(values: readonly number[]): number {
  const sum = values.reduce((total, value) => total + value * value, 0);
  return Math.sqrt(sum / values.length);
}

function still(x: number) {
  return [{ x, y: 0.4, z: 0, visibility: 1 }];
}

describe("landmark smoother", () => {
  it("drops jitter under 0.02 RMS and reaches a step within 4 frames", () => {
    const smoother = new LandmarkSmoother();
    const rand = mulberry32(7);
    const truth = 0.5;
    const errors: number[] = [];
    const rawErrors: number[] = [];

    for (let frame = 0; frame < 240; frame += 1) {
      const sample = truth + gaussian(rand) * NOISE_SIGMA;
      rawErrors.push(sample - truth);
      const smoothed = smoother.smooth(still(sample), frame * FRAME_MS);
      if (frame >= 40) errors.push(smoothed[0].x - truth);
    }

    const smoothedRms = rms(errors);
    const rawRms = rms(rawErrors.slice(40));
    expect(smoothedRms).toBeLessThan(JITTER_RMS_THRESHOLD);
    expect(smoothedRms).toBeLessThan(rawRms);

    const step = new LandmarkSmoother();
    const start = 0.2;
    const target = 0.7;
    for (let frame = 0; frame < 60; frame += 1) {
      step.smooth(still(start), frame * FRAME_MS);
    }
    let lagFrames = 0;
    let settled = false;
    for (let frame = 0; frame < 10; frame += 1) {
      lagFrames += 1;
      const smoothed = step.smooth(still(target), (60 + frame) * FRAME_MS);
      if (Math.abs(smoothed[0].x - target) <= STEP_TOLERANCE) {
        settled = true;
        break;
      }
    }
    expect(settled).toBe(true);
    expect(lagFrames).toBeLessThanOrEqual(LAG_FRAMES);
  });
});
