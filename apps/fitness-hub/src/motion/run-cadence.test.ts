import { describe, expect, it } from "vitest";
import { baselineFor, bodyPose, setVisibility } from "../tracking/dodge-test-helpers.ts";
import type { BodySpec } from "../tracking/fixtures.ts";
import { PoseIndex, type StageLandmark } from "../tracking/types.ts";
import { RunCadenceDetector } from "./run-cadence.ts";

const DT = 1000 / 30;
const FAR: BodySpec = { cx: 960, noseY: 360, shoulderY: 400, hipY: 520, kneeY: 625, ankleY: 715, halfWidth: 50 };
const NEAR: BodySpec = { cx: 960, noseY: 190, shoulderY: 280, hipY: 560, kneeY: 805, ankleY: 1010, halfWidth: 115 };

/** Alternating knee lifts: each knee rises by `amp` torso heights, antiphase, at `stepsPerSec`. */
function runPose(b: BodySpec, tMs: number, stepsPerSec: number, amp: number, hideKnees = false): StageLandmark[] {
  const p = bodyPose(b);
  const torso = b.hipY - b.shoulderY;
  const phase = (2 * Math.PI * (stepsPerSec / 2) * tMs) / 1000;
  const l = Math.max(0, Math.sin(phase)) * amp * torso;
  const r = Math.max(0, -Math.sin(phase)) * amp * torso;
  p[PoseIndex.leftKnee] = { ...p[PoseIndex.leftKnee]!, y: p[PoseIndex.leftKnee]!.y - l };
  p[PoseIndex.rightKnee] = { ...p[PoseIndex.rightKnee]!, y: p[PoseIndex.rightKnee]!.y - r };
  return hideKnees ? setVisibility(p, [PoseIndex.leftKnee, PoseIndex.rightKnee], 0.1) : p;
}

function simulate(det: RunCadenceDetector, b: BodySpec, ms: number, fn: (t: number) => StageLandmark[] | null) {
  const base = baselineFor(b);
  let last = det.update(fn(0), base, 0);
  let t = 0;
  for (let e = DT; e <= ms; e += DT) {
    t = e;
    last = det.update(fn(e), base, t);
  }
  return { last, t };
}

describe("RunCadenceDetector", () => {
  it("standing still and small jitter report 0", () => {
    const det = new RunCadenceDetector("family_standard");
    const r = simulate(det, NEAR, 4000, (t) => runPose(NEAR, t, 3, 0.015));
    expect(r.last.speed01).toBe(0);
    expect(r.last.cadenceHz).toBe(0);
    const still = new RunCadenceDetector("toddler_easy");
    expect(simulate(still, FAR, 3000, () => bodyPose(FAR)).last.speed01).toBe(0);
  });

  for (const [name, b] of [["torso 120", FAR], ["torso 280", NEAR]] as const) {
    it("estimates slow, medium and fast cadence (" + name + ")", () => {
      const out: number[] = [];
      for (const sps of [1.6, 2.6, 3.6]) {
        const det = new RunCadenceDetector("family_standard");
        const r = simulate(det, b, 4000, (t) => runPose(b, t, sps, 0.3));
        out.push(r.last.cadenceHz);
        expect(r.last.cadenceHz).toBeGreaterThan(sps * 0.7);
        expect(r.last.cadenceHz).toBeLessThan(sps * 1.3);
        expect(r.last.measuredBy).toBe("knees");
      }
      expect(out[0]!).toBeLessThan(out[1]!);
      expect(out[1]!).toBeLessThan(out[2]!);
      const fast = new RunCadenceDetector("family_standard");
      expect(simulate(fast, b, 4000, (t) => runPose(b, t, 4.2, 0.3)).last.speed01).toBeGreaterThan(0.9);
    });
  }

  it("toddler_easy accepts smaller knee lifts than family_standard", () => {
    const tod = new RunCadenceDetector("toddler_easy");
    const fam = new RunCadenceDetector("family_standard");
    const a = simulate(tod, NEAR, 4000, (t) => runPose(NEAR, t, 2.4, 0.06)).last;
    const c = simulate(fam, NEAR, 4000, (t) => runPose(NEAR, t, 2.4, 0.06)).last;
    expect(a.speed01).toBeGreaterThan(0.3);
    expect(c.speed01).toBe(0);
  });

  it("decays gently to 0 after stopping", () => {
    const det = new RunCadenceDetector("family_standard");
    const base = baselineFor(NEAR);
    const r = simulate(det, NEAR, 4000, (t) => runPose(NEAR, t, 3.5, 0.3));
    expect(r.last.speed01).toBeGreaterThan(0.7);
    let t = r.t;
    const trace: number[] = [];
    for (let e = 0; e < 3000; e += DT) {
      t += DT;
      trace.push(det.update(bodyPose(NEAR), base, t).speed01);
    }
    expect(trace[5]!).toBeGreaterThan(0.3);
    expect(trace[trace.length - 1]!).toBe(0);
    // after the idle hold, the decay is monotonic
    for (let i = 25; i < trace.length; i++) expect(trace[i]!).toBeLessThanOrEqual(trace[i - 1]! + 1e-9);
  });

  it("uses hip bounce when knees are hidden", () => {
    const det = new RunCadenceDetector("family_standard");
    const base = baselineFor(NEAR);
    const torso = 280;
    let last = det.update(bodyPose(NEAR), base, 0);
    for (let e = DT; e <= 4000; e += DT) {
      const bob = 0.1 * torso * (1 - Math.cos((2 * Math.PI * 3 * e) / 1000));
      let p = bodyPose(NEAR).map((l) => ({ ...l, y: l.y - bob }));
      p = setVisibility(p, [PoseIndex.leftKnee, PoseIndex.rightKnee, PoseIndex.leftAnkle, PoseIndex.rightAnkle], 0.1);
      last = det.update(p, base, e);
    }
    expect(last.measuredBy).toBe("bounce");
    expect(last.speed01).toBeGreaterThan(0.4);
    expect(last.cadenceHz).toBeGreaterThan(2);
  });

  it("shoulder-only bounce works when hips and legs are hidden", () => {
    const det = new RunCadenceDetector("toddler_easy");
    const base = baselineFor(FAR);
    const torso = 120;
    let last = det.update(bodyPose(FAR), base, 0);
    for (let e = DT; e <= 4000; e += DT) {
      const bob = 0.07 * torso * (1 - Math.cos((2 * Math.PI * 2.5 * e) / 1000));
      let p = bodyPose(FAR).map((l) => ({ ...l, y: l.y - bob }));
      p = setVisibility(p, [PoseIndex.leftHip, PoseIndex.rightHip, PoseIndex.leftKnee, PoseIndex.rightKnee], 0.1);
      last = det.update(p, base, e);
    }
    expect(last.measuredBy).toBe("bounce");
    expect(last.speed01).toBeGreaterThan(0.3);
  });

  it("holds speed through a brief dropout, then decays", () => {
    const det = new RunCadenceDetector("family_standard");
    const base = baselineFor(NEAR);
    const r = simulate(det, NEAR, 4000, (t) => runPose(NEAR, t, 3.5, 0.3));
    const before = r.last.speed01;
    let t = r.t;
    for (let e = 0; e < 250; e += DT) {
      t += DT;
      expect(det.update(null, base, t).speed01).toBeCloseTo(before, 6);
    }
    for (let e = 0; e < 3000; e += DT) {
      t += DT;
      det.update(null, base, t);
    }
    expect(det.update(null, base, t + DT).speed01).toBe(0);
  });
});
