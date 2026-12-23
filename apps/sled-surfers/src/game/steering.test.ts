import { describe, expect, it } from "vitest";
import { armTilt, mapTiltToSteer, steerZone, TiltSmoother, SteerTracker } from "./steering.ts";
import { POSE_LANDMARK_COUNT, type Landmark } from "../tracking/types.ts";

const ASPECT = 16 / 9;

/** Mirrored skeleton with both wrists on a line tilted by `deg` (visual degrees). */
function poseWithTilt(deg: number, visibility = 1): Landmark[] {
  const lm: Landmark[] = Array.from({ length: POSE_LANDMARK_COUNT }, () => ({
    x: 0.5, y: 0.5, z: 0, visibility: 1,
  }));
  const set = (i: number, x: number, y: number, v = visibility) => { lm[i] = { x, y, z: 0, visibility: v }; };
  set(11, 0.42, 0.4); set(12, 0.58, 0.4); // shoulders
  const rad = (deg * Math.PI) / 180;
  // pixel-space half span 0.2 image widths; y normalized = dy_px / height
  const dx = 0.2;
  const dy = (dx * ASPECT * Math.tan(rad));
  set(13, 0.5 - dx * 0.75, 0.4 - dy * 0.75); set(14, 0.5 + dx * 0.75, 0.4 + dy * 0.75); // elbows
  set(15, 0.5 - dx, 0.4 - dy); set(16, 0.5 + dx, 0.4 + dy); // wrists
  return lm;
}

describe("mapTiltToSteer", () => {
  it("does nothing inside the 6° dead zone", () => {
    expect(mapTiltToSteer(0)).toBe(0);
    expect(mapTiltToSteer(5.9)).toBe(0);
    expect(mapTiltToSteer(-5.9)).toBe(0);
  });
  it("steers proportionally from 6° to 30°", () => {
    expect(mapTiltToSteer(18)).toBeCloseTo(0.5, 5);
    expect(mapTiltToSteer(-18)).toBeCloseTo(-0.5, 5);
    expect(mapTiltToSteer(6)).toBeCloseTo(0, 5);
  });
  it("is a full turn from 30° to 40° and clamps past 40°", () => {
    expect(mapTiltToSteer(30)).toBe(1);
    expect(mapTiltToSteer(35)).toBe(1);
    expect(mapTiltToSteer(55)).toBe(1);
    expect(mapTiltToSteer(-45)).toBe(-1);
  });
});

describe("steerZone", () => {
  it("names the five control states", () => {
    expect(steerZone(3, true)).toBe("dead");
    expect(steerZone(-20, true)).toBe("steer");
    expect(steerZone(30, true)).toBe("full");
    expect(steerZone(40, true)).toBe("full");
    expect(steerZone(41, true)).toBe("over");
    expect(steerZone(10, false)).toBe("lost");
  });
});

describe("armTilt", () => {
  it("reads the visual wrist-to-wrist angle; right hand lower is positive", () => {
    const t = armTilt(poseWithTilt(20), ASPECT);
    expect(t?.source).toBe("wrists");
    expect(t?.deg).toBeCloseTo(20, 3);
    expect(armTilt(poseWithTilt(-12), ASPECT)?.deg).toBeCloseTo(-12, 3);
  });
  it("falls back to the elbows when a wrist is not visible", () => {
    const lm = poseWithTilt(20);
    lm[15] = { ...lm[15]!, visibility: 0.1 };
    const t = armTilt(lm, ASPECT);
    expect(t?.source).toBe("elbows");
    expect(t?.deg).toBeCloseTo(20, 3);
  });
  it("falls back to shoulder-to-elbow on the visible side when the other arm is gone", () => {
    const lm = poseWithTilt(20);
    for (const i of [15, 13, 16]) lm[i] = { ...lm[i]!, visibility: 0.1 };
    const t = armTilt(lm, ASPECT);
    expect(t?.source).toBe("shoulder-elbow");
    // Shoulders sit on a level line, so one arm's own angle is steeper than the wrist line; sign and rough size are what matter.
    expect(t?.deg).toBeGreaterThan(15);
    expect(t?.deg).toBeLessThan(45);
    const lm2 = poseWithTilt(-15);
    for (const i of [15, 16, 14]) lm2[i] = { ...lm2[i]!, visibility: 0.1 };
    expect(armTilt(lm2, ASPECT)?.deg).toBeLessThan(-10);
  });
  it("uses the shoulders as a confidence gate", () => {
    const lm = poseWithTilt(20);
    lm[11] = { ...lm[11]!, visibility: 0.1 };
    expect(armTilt(lm, ASPECT)).toBeNull();
  });
  it("is null with no skeleton, and when arms hang straight down", () => {
    expect(armTilt(null, ASPECT)).toBeNull();
    const lm = poseWithTilt(0);
    lm[15] = { x: 0.44, y: 0.75, z: 0, visibility: 1 };
    lm[16] = { x: 0.56, y: 0.75, z: 0, visibility: 1 };
    expect(armTilt(lm, ASPECT)).toBeNull();
  });
});

describe("TiltSmoother", () => {
  it("moves toward the sample with about 60 ms lag and resets", () => {
    const s = new TiltSmoother();
    expect(s.push(0, 0)).toBe(0);
    const v = s.push(30, 60);
    expect(v).toBeGreaterThan(15);
    expect(v).toBeLessThan(22);
    s.reset();
    expect(s.push(10, 1000)).toBe(10);
  });
});

describe("SteerTracker", () => {
  const dt = 1000 / 30;
  it("decays steer to 0 over 250 ms after 300 ms lost, and slows after 1.5 s", () => {
    const tr = new SteerTracker();
    let t = 0;
    for (let i = 0; i < 60; i++, t += dt) tr.update(poseWithTilt(35), t, ASPECT);
    expect(tr.state.steer).toBeCloseTo(1, 2);
    const lostAt = t;
    let out = tr.update(null, t, ASPECT);
    expect(out.lost).toBe(false);
    for (; t < lostAt + 320; t += dt) out = tr.update(null, t, ASPECT);
    expect(out.lost).toBe(true);
    expect(out.zone).toBe("lost");
    for (; t < lostAt + 300 + 260; t += dt) out = tr.update(null, t, ASPECT);
    expect(out.steer).toBeCloseTo(0, 5);
    expect(out.timeScale).toBe(1);
    for (; t < lostAt + 1600; t += dt) out = tr.update(null, t, ASPECT);
    expect(out.timeScale).toBeCloseTo(0.3, 5);
    out = tr.update(poseWithTilt(0), t + dt, ASPECT);
    expect(out.lost).toBe(false);
    expect(out.timeScale).toBe(1);
  });
});
