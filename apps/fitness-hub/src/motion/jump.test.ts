import { describe, expect, it } from "vitest";
import { baselineFor, bodyPose, setVisibility } from "../tracking/dodge-test-helpers.ts";
import type { BodySpec } from "../tracking/fixtures.ts";
import { PoseIndex, type StageLandmark } from "../tracking/types.ts";
import { JumpDetector, DEFAULT_JUMP } from "./jump.ts";

const DT = 1000 / 30;

/** Bodies with torso heights of 120 px and 280 px. */
const FAR: BodySpec = { cx: 960, noseY: 360, shoulderY: 400, hipY: 520, kneeY: 625, ankleY: 715, halfWidth: 50 };
const NEAR: BodySpec = { cx: 960, noseY: 190, shoulderY: 280, hipY: 560, kneeY: 805, ankleY: 1010, halfWidth: 115 };

/** Lift the whole body by `lift` torso heights (smaller y). */
function lifted(b: BodySpec, lift: number, opts: { hideHips?: boolean; hideFeet?: boolean } = {}): StageLandmark[] {
  let p = bodyPose(b);
  const dy = lift * (b.hipY - b.shoulderY);
  p = p.map((l) => ({ ...l, y: l.y - dy }));
  if (opts.hideHips) p = setVisibility(p, [PoseIndex.leftHip, PoseIndex.rightHip], 0.1);
  if (opts.hideFeet) p = setVisibility(p, [PoseIndex.leftAnkle, PoseIndex.rightAnkle, PoseIndex.leftKnee, PoseIndex.rightKnee], 0.1);
  return p;
}

/** Simulate a hop: lift follows a half-sine up to `peak` torso heights over `durMs`. Returns jumps fired. */
function hop(det: JumpDetector, b: BodySpec, peak: number, durMs: number, t0: number, opts: { hideHips?: boolean; hideFeet?: boolean } = {}): { jumps: number; t: number } {
  const base = baselineFor(b);
  let jumps = 0;
  let t = t0;
  for (let e = 0; e <= durMs; e += DT) {
    const lift = peak * Math.sin((Math.PI * e) / durMs);
    if (det.update(lifted(b, lift, opts), base, t).justJumped) jumps++;
    t += DT;
  }
  return { jumps, t };
}

function stand(det: JumpDetector, b: BodySpec, ms: number, t0: number, jitter = 0): { jumps: number; t: number } {
  const base = baselineFor(b);
  let jumps = 0;
  let t = t0;
  for (let e = 0; e < ms; e += DT) {
    const lift = jitter * Math.sin(e / 40);
    if (det.update(lifted(b, lift), base, t).justJumped) jumps++;
    t += DT;
  }
  return { jumps, t };
}

describe("JumpDetector thresholds", () => {
  it("uses Designer ratios converted to torso heights and the 320 ms cooldown", () => {
    expect(DEFAULT_JUMP.cooldownMs).toBe(320);
    expect(DEFAULT_JUMP.tiers.toddler_easy.minHipLift).toBeCloseTo(0.038 * 2.9, 6);
    expect(DEFAULT_JUMP.tiers.family_standard.minHipLift).toBeCloseTo(0.065 * 2.9, 6);
    expect(DEFAULT_JUMP.tiers.toddler_easy.holdAirtimeMs).toBe(80);
    expect(DEFAULT_JUMP.tiers.family_standard.holdAirtimeMs).toBe(110);
  });
});

describe("JumpDetector standing still", () => {
  for (const [name, b] of [["far", FAR], ["near", NEAR]] as const) {
    it("never fires while standing still with small sway (" + name + ")", () => {
      const det = new JumpDetector("family_standard");
      expect(stand(det, b, 5000, 0, 0.02).jumps).toBe(0);
      const tod = new JumpDetector("toddler_easy");
      expect(stand(tod, b, 5000, 0, 0.02).jumps).toBe(0);
    });
  }
});

describe("JumpDetector hops", () => {
  for (const [name, b] of [["torso 120", FAR], ["torso 280", NEAR]] as const) {
    it("detects a real hop exactly once (" + name + ")", () => {
      expect(b.hipY - b.shoulderY).toBe(name === "torso 120" ? 120 : 280);
      const det = new JumpDetector("family_standard");
      expect(hop(det, b, 0.3, 500, 0).jumps).toBe(1);
    });

    it("small toddler hop registers in toddler_easy but not family_standard (" + name + ")", () => {
      const toddler = new JumpDetector("toddler_easy");
      expect(hop(toddler, b, 0.13, 400, 0).jumps).toBe(1);
      const family = new JumpDetector("family_standard");
      expect(hop(family, b, 0.13, 400, 0).jumps).toBe(0);
    });

    it("works with feet and knees cropped (" + name + ")", () => {
      const det = new JumpDetector("family_standard");
      expect(hop(det, b, 0.3, 500, 0, { hideFeet: true }).jumps).toBe(1);
    });
  }

  it("falls back to shoulders when hips are occluded", () => {
    const det = new JumpDetector("family_standard");
    const base = baselineFor(NEAR);
    let jumps = 0;
    let sawShoulders = false;
    for (let e = 0; e <= 500; e += DT) {
      const s = det.update(lifted(NEAR, 0.3 * Math.sin((Math.PI * e) / 500), { hideHips: true, hideFeet: true }), base, e);
      if (s.justJumped) jumps++;
      if (s.measuredBy === "shoulders") sawShoulders = true;
    }
    expect(sawShoulders).toBe(true);
    expect(jumps).toBe(1);
  });
});

describe("JumpDetector refractory and landing", () => {
  it("does not double-fire mid-air", () => {
    const det = new JumpDetector("family_standard");
    const base = baselineFor(NEAR);
    const fired: number[] = [];
    let t = 0;
    for (; t < 1500; t += DT) {
      const lift = 0.3 + 0.05 * Math.sin(t / 60);
      if (det.update(lifted(NEAR, lift), base, t).justJumped) fired.push(t);
    }
    expect(fired.length).toBe(1);
    expect(det.update(lifted(NEAR, 0.3), base, t).airborne).toBe(true);
  });

  it("after landing, a later hop fires again", () => {
    const det = new JumpDetector("family_standard");
    const base = baselineFor(NEAR);
    const r = hop(det, NEAR, 0.3, 450, 0);
    expect(r.jumps).toBe(1);
    let t = r.t;
    let extra = 0;
    for (let e = 0; e < 500; e += DT, t += DT) if (det.update(lifted(NEAR, 0.0), base, t).justJumped) extra++;
    expect(extra).toBe(0);
    expect(hop(det, NEAR, 0.3, 450, t).jumps).toBe(1);
  });

  it("brief pose dropout does not fire and does not lose the airborne state", () => {
    const det = new JumpDetector("family_standard");
    const base = baselineFor(NEAR);
    let t = 0;
    let jumps = 0;
    for (let i = 0; i < 60; i++, t += DT) if (det.update(null, base, t).justJumped) jumps++;
    expect(jumps).toBe(0);
    for (let e = 0; e <= 300; e += DT, t += DT) if (det.update(lifted(NEAR, 0.3 * Math.min(1, e / 150)), base, t).justJumped) jumps++;
    expect(jumps).toBe(1);
    for (let e = 0; e < 200; e += DT, t += DT) {
      const s = det.update(null, base, t);
      expect(s.justJumped).toBe(false);
      expect(s.airborne).toBe(true);
    }
    for (let e = 0; e < 150; e += DT, t += DT) if (det.update(lifted(NEAR, 0.3), base, t).justJumped) jumps++;
    expect(jumps).toBe(1);
  });

  it("reports liftNormalized in torso heights", () => {
    const det = new JumpDetector("family_standard");
    const s = det.update(lifted(FAR, 0.25), baselineFor(FAR), 0);
    expect(s.liftNormalized).toBeCloseTo(0.25, 2);
  });
});
