import { describe, expect, it } from "vitest";
import { ADULT, TODDLER, baselineFor, bodyPose, setVisibility, shiftX } from "./dodge-test-helpers.ts";
import { DEFAULT_LANES, LaneDetector, laneAt, lateralSample } from "./lanes.ts";
import { PoseIndex, type StageLandmark } from "./types.ts";

const base = baselineFor(ADULT);
const at = (u: number): StageLandmark[] => shiftX(bodyPose(ADULT), u * DEFAULT_LANES.laneWidthPx);

/** Feed a sequence of offsets every 33 ms; return lane after each. */
function feed(d: LaneDetector, us: number[], t0 = 0): number[] {
  const out: number[] = [];
  us.forEach((u, i) => out.push(d.update(at(u), base, t0 + i * 33).lane));
  return out;
}

describe("lane mapping", () => {
  it("3 lanes: left 0, centre 1, right 2", () => {
    expect(laneAt(-0.8, 3)).toBe(0);
    expect(laneAt(0, 3)).toBe(1);
    expect(laneAt(0.8, 3)).toBe(2);
  });
  it("2 lanes: left 0, right 1", () => {
    expect(laneAt(-0.3, 2)).toBe(0);
    expect(laneAt(0.3, 2)).toBe(1);
  });
  it("defaults to 3 lanes, Designer margin 0.12 and hold 120 ms", () => {
    expect(DEFAULT_LANES).toMatchObject({ laneCount: 3, boundaryMarginFraction: 0.12, holdMs: 120, laneWidthPx: 405 });
  });
  it("starts in the centre lane (3) or left lane (2)", () => {
    expect(new LaneDetector().currentLane).toBe(1);
    expect(new LaneDetector({ laneCount: 2 }).currentLane).toBe(0);
  });
  it("reports normalizedX relative to the calibrated centre", () => {
    const d = new LaneDetector();
    const s = d.update(at(0.4), base, 0);
    expect(s.normalizedX).toBeCloseTo(0.4, 6);
    expect(s.tracked).toBe(true);
    expect(s.source).toBe("hips");
  });
  it("uses stage centre when uncalibrated", () => {
    const d = new LaneDetector({}, 960);
    expect(d.update(at(0), null, 0).normalizedX).toBeCloseTo(0, 6);
  });
  it("follows an off-centre calibration", () => {
    const d = new LaneDetector();
    const shifted = { ...base, centerX: 1060 };
    const s = d.update(shiftX(bodyPose(ADULT), 100), shifted, 0);
    expect(s.normalizedX).toBeCloseTo(0, 6);
  });
});

describe("3-lane changes with hysteresis", () => {
  it("changes to the right lane after crossing boundary + margin and holding 120 ms", () => {
    const d = new LaneDetector();
    const lanes = feed(d, [0, 0.7, 0.7, 0.7, 0.7, 0.7]);
    expect(lanes[1]).toBe(1); // just crossed, dwell not met
    expect(lanes[lanes.length - 1]).toBe(2);
  });
  it("changes to the left lane", () => {
    const d = new LaneDetector();
    const lanes = feed(d, [-0.7, -0.7, -0.7, -0.7, -0.7, -0.7]);
    expect(lanes[lanes.length - 1]).toBe(0);
  });
  it("does not change when past the boundary but inside the margin", () => {
    const d = new LaneDetector();
    const lanes = feed(d, Array(10).fill(0.58)); // boundary 0.5, margin 0.12 -> needs > 0.62
    expect(new Set(lanes)).toEqual(new Set([1]));
  });
  it("oscillating around a boundary stays locked", () => {
    const d = new LaneDetector();
    const seq = Array.from({ length: 60 }, (_, i) => 0.5 + (i % 2 ? 0.08 : -0.08));
    const lanes = feed(d, seq);
    expect(new Set(lanes)).toEqual(new Set([1]));
  });
  it("a brief excursion past the margin shorter than holdMs does not switch", () => {
    const d = new LaneDetector();
    const lanes = feed(d, [0, 0.8, 0.8, 0, 0, 0]);
    expect(new Set(lanes)).toEqual(new Set([1]));
  });
  it("returns to centre only after crossing back past the margin", () => {
    const d = new LaneDetector();
    feed(d, Array(8).fill(0.9));
    expect(d.currentLane).toBe(2);
    feed(d, Array(8).fill(0.45), 1000); // inside centre but not past 0.5 - 0.12
    expect(d.currentLane).toBe(2);
    feed(d, Array(8).fill(0.3), 2000);
    expect(d.currentLane).toBe(1);
  });
  it("can jump from left to right across the centre", () => {
    const d = new LaneDetector();
    feed(d, Array(8).fill(-0.9));
    expect(d.currentLane).toBe(0);
    feed(d, Array(8).fill(0.9), 1000);
    expect(d.currentLane).toBe(2);
  });
});

describe("2-lane changes with hysteresis", () => {
  it("switches right and left across the centre with margin", () => {
    const d = new LaneDetector({ laneCount: 2 });
    feed(d, Array(8).fill(0.3));
    expect(d.currentLane).toBe(1);
    feed(d, Array(8).fill(-0.05), 1000);
    expect(d.currentLane).toBe(1);
    feed(d, Array(8).fill(-0.3), 2000);
    expect(d.currentLane).toBe(0);
  });
  it("oscillating around the centre line stays locked", () => {
    const d = new LaneDetector({ laneCount: 2 });
    feed(d, Array(8).fill(0.3));
    const lanes = feed(d, Array.from({ length: 40 }, (_, i) => (i % 2 ? 0.1 : -0.1)), 1000);
    expect(new Set(lanes)).toEqual(new Set([1]));
  });
  it("toddler assist margin 0.08 switches sooner", () => {
    const d = new LaneDetector({ laneCount: 2, boundaryMarginFraction: 0.08 });
    feed(d, Array(8).fill(0.1));
    expect(d.currentLane).toBe(1);
  });
});

describe("hip to shoulder fallback", () => {
  it("uses shoulders when hips are occluded", () => {
    const p = setVisibility(shiftX(bodyPose(ADULT), 0.8 * 405), [PoseIndex.leftHip, PoseIndex.rightHip], 0.1);
    expect(lateralSample(p)?.source).toBe("shoulders");
    const d = new LaneDetector();
    let s = d.update(p, base, 0);
    for (let t = 33; t < 300; t += 33) s = d.update(p, base, t);
    expect(s.source).toBe("shoulders");
    expect(s.lane).toBe(2);
  });
  it("is untracked when hips and shoulders are both occluded", () => {
    const p = setVisibility(bodyPose(ADULT), [PoseIndex.leftHip, PoseIndex.rightHip, PoseIndex.leftShoulder, PoseIndex.rightShoulder], 0.1);
    expect(lateralSample(p)).toBeNull();
  });
});

describe("missing pose", () => {
  it("keeps the last lane during the grace period, then reports tracked false", () => {
    const d = new LaneDetector({ lostGraceMs: 300 });
    feed(d, Array(8).fill(0.9));
    const soon = d.update(null, base, 8 * 33 + 100);
    expect(soon.lane).toBe(2);
    expect(soon.tracked).toBe(true);
    const later = d.update(null, base, 8 * 33 + 600);
    expect(later.lane).toBe(2);
    expect(later.tracked).toBe(false);
  });
  it("works for a toddler-sized body", () => {
    const tb = baselineFor(TODDLER);
    const d = new LaneDetector();
    let s = d.update(shiftX(bodyPose(TODDLER), -0.9 * 405), tb, 0);
    for (let t = 33; t < 300; t += 33) s = d.update(shiftX(bodyPose(TODDLER), -0.9 * 405), tb, t);
    expect(s.lane).toBe(0);
  });
});
