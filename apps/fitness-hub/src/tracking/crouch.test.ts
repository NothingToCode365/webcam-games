import { describe, expect, it } from "vitest";
import { ADULT, TODDLER, baselineFor, bodyPose, lowerUpper, setVisibility } from "./dodge-test-helpers.ts";
import { CrouchDetector, DEFAULT_CROUCH, TODDLER_CROUCH, bodyRatioToTorsoDrop } from "./crouch.ts";
import { PoseIndex, type StageLandmark } from "./types.ts";
import type { BodySpec } from "./fixtures.ts";

const torso = (b: BodySpec): number => b.hipY - b.shoulderY;
/** Pose with head and shoulders lowered by ratio * torsoHeight. */
const dropped = (b: BodySpec, ratio: number): StageLandmark[] => lowerUpper(bodyPose(b), ratio * torso(b));

function hold(d: CrouchDetector, p: StageLandmark[] | null, b: BodySpec, t0: number, ms: number) {
  let s = d.update(p, baselineFor(b), t0);
  for (let t = t0 + 33; t <= t0 + ms; t += 33) s = d.update(p, baselineFor(b), t);
  return s;
}

describe("crouch defaults", () => {
  it("derives torso thresholds from the Designer's body-height ratios", () => {
    expect(bodyRatioToTorsoDrop(0.78)).toBeCloseTo(0.638, 3);
    expect(bodyRatioToTorsoDrop(0.85)).toBeCloseTo(0.435, 3);
    expect(DEFAULT_CROUCH.enterDropRatio).toBe(0.64);
    expect(DEFAULT_CROUCH.exitDropRatio).toBe(0.44);
    expect(DEFAULT_CROUCH.minHoldMs).toBe(100);
  });
  it("adult fixture torso is 240 and toddler 110", () => {
    expect(torso(ADULT)).toBe(240);
    expect(torso(TODDLER)).toBe(110);
  });
});

describe("CrouchDetector", () => {
  for (const [name, b] of [["adult", ADULT], ["toddler", TODDLER]] as const) {
    it(name + ": standing is not crouching and ratio is ~0", () => {
      const d = new CrouchDetector();
      const s = hold(d, bodyPose(b), b, 0, 300);
      expect(s.crouching).toBe(false);
      expect(s.crouchRatio).toBeCloseTo(0, 6);
      expect(s.tracked).toBe(true);
    });
    it(name + ": enters crouch past the enter threshold", () => {
      const d = new CrouchDetector();
      expect(hold(d, dropped(b, 0.7), b, 0, 300).crouching).toBe(true);
    });
    it(name + ": does not enter below the enter threshold", () => {
      const d = new CrouchDetector();
      expect(hold(d, dropped(b, 0.55), b, 0, 500).crouching).toBe(false);
    });
    it(name + ": stays crouched between exit and enter thresholds (hysteresis)", () => {
      const d = new CrouchDetector();
      hold(d, dropped(b, 0.8), b, 0, 300);
      expect(d.isCrouching).toBe(true);
      expect(hold(d, dropped(b, 0.5), b, 400, 400).crouching).toBe(true);
      expect(hold(d, dropped(b, 0.3), b, 1000, 400).crouching).toBe(false);
    });
  }

  it("gives the same result for toddler and adult at the same relative drop", () => {
    const a = new CrouchDetector();
    const t = new CrouchDetector();
    expect(hold(a, dropped(ADULT, 0.66), ADULT, 0, 300).crouching).toBe(hold(t, dropped(TODDLER, 0.66), TODDLER, 0, 300).crouching);
    expect(hold(a, dropped(ADULT, 0.6), ADULT, 0, 300).crouching).toBe(hold(t, dropped(TODDLER, 0.6), TODDLER, 0, 300).crouching);
  });

  it("toddler assist enters at a smaller drop", () => {
    const d = new CrouchDetector(TODDLER_CROUCH);
    expect(hold(d, dropped(TODDLER, 0.5), TODDLER, 0, 300).crouching).toBe(true);
  });

  it("a single-frame dip does not count as a crouch (min hold)", () => {
    const d = new CrouchDetector();
    d.update(bodyPose(ADULT), baselineFor(ADULT), 0);
    expect(d.update(dropped(ADULT, 0.9), baselineFor(ADULT), 33).crouching).toBe(false);
    expect(d.update(bodyPose(ADULT), baselineFor(ADULT), 66).crouching).toBe(false);
  });

  it("works when the nose is hidden but shoulders are visible, and vice versa", () => {
    const d = new CrouchDetector();
    const p = setVisibility(dropped(ADULT, 0.8), [PoseIndex.nose], 0.1);
    expect(hold(d, p, ADULT, 0, 300).crouching).toBe(true);
    const d2 = new CrouchDetector();
    const q = setVisibility(dropped(ADULT, 0.8), [PoseIndex.leftShoulder, PoseIndex.rightShoulder], 0.1);
    expect(hold(d2, q, ADULT, 0, 300).crouching).toBe(true);
  });

  it("does not depend on ankles or feet", () => {
    const d = new CrouchDetector();
    const feet = [PoseIndex.leftAnkle, PoseIndex.rightAnkle, PoseIndex.leftHeel, PoseIndex.rightHeel, PoseIndex.leftFootIndex, PoseIndex.rightFootIndex, PoseIndex.leftKnee, PoseIndex.rightKnee];
    const p = setVisibility(dropped(TODDLER, 0.8), feet, 0);
    expect(hold(d, p, TODDLER, 0, 300).crouching).toBe(true);
  });

  it("missing pose: keeps last state briefly, then tracked false", () => {
    const d = new CrouchDetector({ lostGraceMs: 300 });
    hold(d, dropped(ADULT, 0.8), ADULT, 0, 300);
    const soon = d.update(null, baselineFor(ADULT), 450);
    expect(soon.crouching).toBe(true);
    expect(soon.tracked).toBe(true);
    const later = d.update(null, baselineFor(ADULT), 1200);
    expect(later.crouching).toBe(true);
    expect(later.tracked).toBe(false);
  });

  it("without a baseline it reports untracked", () => {
    const d = new CrouchDetector();
    const s = d.update(dropped(ADULT, 0.9), null, 0);
    expect(s.tracked).toBe(false);
    expect(s.crouching).toBe(false);
  });
});
