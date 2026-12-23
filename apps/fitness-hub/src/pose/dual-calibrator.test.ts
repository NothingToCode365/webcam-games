import { describe, expect, it } from "vitest";
import { bodyPose } from "../tracking/dodge-test-helpers.ts";
import { DualStandingCalibrator } from "./dual-calibrator.ts";
import type { StagePose } from "../tracking/types.ts";

const DT = 1000 / 30;
const parent = (): StagePose => bodyPose({ cx: 650, noseY: 250, shoulderY: 330, hipY: 610, kneeY: 800, ankleY: 960, halfWidth: 110 });
const toddler = (): StagePose => bodyPose({ cx: 1270, noseY: 520, shoulderY: 580, hipY: 710, kneeY: 820, ankleY: 905, halfWidth: 60 });

describe("DualStandingCalibrator", () => {
  it("calibrates a tall parent (P1) and a toddler (P2) independently", () => {
    const cal = new DualStandingCalibrator();
    let s = cal.update({ p1: parent(), p2: toddler() }, 0);
    for (let t = DT; t <= 4000; t += DT) s = cal.update({ p1: parent(), p2: toddler() }, t);
    expect(s.bothReady).toBe(true);
    expect(s.p1!.torsoHeight).toBeCloseTo(280, 0);
    expect(s.p2!.torsoHeight).toBeCloseTo(130, 0);
    expect(s.p1Progress01).toBe(1);
    expect(s.p2Progress01).toBe(1);
  });

  it("one player missing does not block the other", () => {
    const cal = new DualStandingCalibrator();
    let s = cal.update({ p1: parent(), p2: null }, 0);
    for (let t = DT; t <= 4000; t += DT) s = cal.update({ p1: parent(), p2: null }, t);
    expect(s.p1).not.toBeNull();
    expect(s.p2).toBeNull();
    expect(s.bothReady).toBe(false);
    for (let t = 4000 + DT; t <= 8000; t += DT) s = cal.update({ p1: parent(), p2: toddler() }, t);
    expect(s.bothReady).toBe(true);
  });

  it("a player standing in the other player's zone does not calibrate", () => {
    const cal = new DualStandingCalibrator();
    const wrongSide = bodyPose({ cx: 1270, noseY: 250, shoulderY: 330, hipY: 610, kneeY: 800, ankleY: 960, halfWidth: 110 });
    let s = cal.update({ p1: wrongSide, p2: null }, 0);
    for (let t = DT; t <= 4000; t += DT) s = cal.update({ p1: wrongSide, p2: null }, t);
    expect(s.p1).toBeNull();
  });

  it("reset clears both baselines", () => {
    const cal = new DualStandingCalibrator();
    let s = cal.update({ p1: parent(), p2: toddler() }, 0);
    for (let t = DT; t <= 4000; t += DT) s = cal.update({ p1: parent(), p2: toddler() }, t);
    cal.reset();
    s = cal.update({ p1: null, p2: null }, 5000);
    expect(s.p1).toBeNull();
    expect(s.bothReady).toBe(false);
  });
});
