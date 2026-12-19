import { describe, expect, it } from "vitest";
import { coverMapping } from "../stage/layout.ts";
import { StandingCalibrator, CALIBRATION_BOX_1P } from "./calibration.ts";
import { ADULT_STANDING, TODDLER_FEET_CLIPPED, TODDLER_STANDING, makeRawPose, type BodySpec } from "./fixtures.ts";
import { rawPoseToStage } from "./transform.ts";
import type { StagePose } from "./types.ts";

const m = coverMapping(1280, 720, true);
const stage = (b: BodySpec): StagePose => rawPoseToStage(m, makeRawPose(b))!;
const move = (b: BodySpec, dx: number): BodySpec => ({ ...b, cx: b.cx + dx });

/** Feed a constant pose every 33 ms from t0 to t1 inclusive; returns the last state. */
function hold(c: StandingCalibrator, pose: StagePose | null, t0: number, t1: number) {
  let s = c.current;
  for (let t = t0; t <= t1; t += 33) s = c.update(pose, t);
  return s;
}

describe("StandingCalibrator", () => {
  it("uses the Designer's 1P calibration zone", () => {
    expect(CALIBRATION_BOX_1P).toEqual({ x: 690, y: 236, w: 540, h: 744 });
  });

  it("fills over 2000 ms and then completes", () => {
    const c = new StandingCalibrator();
    const pose = stage(ADULT_STANDING);
    c.update(pose, 0);
    const half = hold(c, pose, 33, 990);
    expect(half.phase).toBe("holding");
    expect(half.progress).toBeGreaterThan(0.45);
    expect(half.progress).toBeLessThan(0.55);
    const before = hold(c, pose, 1023, 1950);
    expect(before.baseline).toBeNull();
    const done = hold(c, pose, 1983, 2040);
    expect(done.phase).toBe("done");
    expect(done.progress).toBe(1);
    expect(done.baseline).not.toBeNull();
  });

  it("produces an adult baseline with the measured torso height and visible ankles", () => {
    const c = new StandingCalibrator();
    const s = hold(c, stage(ADULT_STANDING), 0, 2100);
    const b = s.baseline!;
    expect(b.torsoHeight).toBeCloseTo(200, 3);
    expect(b.noseY).toBeCloseTo(330, 3);
    expect(b.shoulderY).toBeCloseTo(410, 3);
    expect(b.hipY).toBeCloseTo(610, 3);
    expect(b.centerX).toBeCloseTo(960, 3);
    expect(b.ankleY).toBeCloseTo(960, 3);
    expect(b.calibratedAtMs).toBeGreaterThanOrEqual(2000);
    expect(Object.isFrozen(b)).toBe(true);
  });

  it("measures a toddler's shorter torso without hardcoded heights", () => {
    const c = new StandingCalibrator();
    const b = hold(c, stage(TODDLER_STANDING), 0, 2100).baseline!;
    expect(b.torsoHeight).toBeCloseTo(110, 3);
    expect(b.ankleY).toBeCloseTo(905, 3);
  });

  it("returns ankleY null when the feet are clipped at the bottom of the frame", () => {
    const c = new StandingCalibrator();
    const b = hold(c, stage(TODDLER_FEET_CLIPPED), 0, 2100).baseline!;
    expect(b).not.toBeNull();
    expect(b.ankleY).toBeNull();
    expect(b.torsoHeight).toBeCloseTo(130, 3);
  });

  it("returns ankleY null when ankles are below the frame even if marked visible", () => {
    const c = new StandingCalibrator();
    const b = hold(c, stage({ ...TODDLER_STANDING, ankleY: 1090 }), 0, 2100).baseline!;
    expect(b.ankleY).toBeNull();
  });

  it("resets progress when the player leaves the box", () => {
    const c = new StandingCalibrator();
    hold(c, stage(TODDLER_STANDING), 0, 1200);
    const out = c.update(stage(move(TODDLER_STANDING, -420)), 1233);
    expect(out.progress).toBe(0);
    expect(out.reason).toBe("outside-box");
    const again = hold(c, stage(TODDLER_STANDING), 1266, 2400);
    expect(again.baseline).toBeNull();
    expect(hold(c, stage(TODDLER_STANDING), 2433, 3300).baseline).not.toBeNull();
  });

  it("tolerates a brief tracking dropout but resets after the grace period", () => {
    const c = new StandingCalibrator({ lostGraceMs: 300 });
    hold(c, stage(ADULT_STANDING), 0, 990);
    const brief = c.update(null, 1100);
    expect(brief.progress).toBeGreaterThan(0.4);
    hold(c, stage(ADULT_STANDING), 1133, 1200);
    expect(c.current.progress).toBeGreaterThan(0.4);
    c.update(null, 1233);
    const lost = c.update(null, 1600);
    expect(lost.progress).toBe(0);
    expect(lost.reason).toBe("no-pose");
  });

  it("resets when the player moves too much", () => {
    const c = new StandingCalibrator();
    hold(c, stage(ADULT_STANDING), 0, 990);
    const moved = c.update(stage(move(ADULT_STANDING, 60)), 1023);
    expect(moved.progress).toBe(0);
    expect(moved.reason).toBe("moving");
  });

  it("ignores small jitter", () => {
    const c = new StandingCalibrator();
    let s = c.current;
    for (let t = 0, i = 0; t <= 2100; t += 33, i++) {
      s = c.update(stage(move(ADULT_STANDING, i % 2 ? 3 : -3)), t);
    }
    expect(s.phase).toBe("done");
  });

  it("waits while there is no pose", () => {
    const c = new StandingCalibrator();
    const s = c.update(null, 0);
    expect(s.phase).toBe("waiting");
    expect(s.progress).toBe(0);
  });

  it("resets fully on reset()", () => {
    const c = new StandingCalibrator();
    hold(c, stage(ADULT_STANDING), 0, 2100);
    c.reset();
    expect(c.current.baseline).toBeNull();
    expect(c.current.progress).toBe(0);
  });
});
