import { describe, expect, it } from "vitest";
import { PoseIndex, type StageLandmark } from "../../tracking/types.ts";
import { HandoffDetector, bodyOf, handDistanceNorm, tierForTime } from "./handoff.ts";

interface PoseOpts {
  cx: number;
  torso?: number;
  /** wrist offsets from centre, in torso units: [dx, dyUp] per wrist; dyUp positive = above shoulder */
  wrists?: [number, number][];
}

function pose(o: PoseOpts): StageLandmark[] {
  const torso = o.torso ?? 200;
  const shoulderY = 400;
  const p: StageLandmark[] = Array.from({ length: 33 }, () => ({ x: o.cx, y: 600, z: 0, visibility: 0 }));
  const set = (i: number, x: number, y: number) => (p[i] = { x, y, z: 0, visibility: 1 });
  set(PoseIndex.leftShoulder, o.cx - 40, shoulderY);
  set(PoseIndex.rightShoulder, o.cx + 40, shoulderY);
  set(PoseIndex.leftHip, o.cx - 30, shoulderY + torso);
  set(PoseIndex.rightHip, o.cx + 30, shoulderY + torso);
  const ws = o.wrists ?? [[-0.5, -0.8], [0.5, -0.8]];
  set(PoseIndex.leftWrist, o.cx + ws[0]![0] * torso, shoulderY - ws[0]![1] * torso);
  set(PoseIndex.rightWrist, o.cx + ws[1]![0] * torso, shoulderY - ws[1]![1] * torso);
  return p;
}

function run(det: HandoffDetector, frames: number, dt: number, from: StageLandmark[] | null, to: StageLandmark[] | null, keyboardPass = false) {
  let last = det.update({ dtSec: 0, from, to });
  for (let i = 0; i < frames; i++) {
    last = det.update({ dtSec: dt, from, to, keyboardPass });
    if (last.passed) break;
  }
  return last;
}

describe("HandoffDetector", () => {
  it("detects a hand touch in the centre zone at different player distances (torsoHeight)", () => {
    for (const torso of [120, 200, 320]) {
      const det = new HandoffDetector();
      det.begin();
      // wrists reaching toward each other, tips close
      const from = pose({ cx: 960 - 0.9 * torso, torso, wrists: [[0.5, -0.3], [0.85, -0.2]] });
      const to = pose({ cx: 960 + 0.9 * torso, torso, wrists: [[-0.85, -0.2], [-0.5, -0.3]] });
      const a = bodyOf(from)!;
      const b = bodyOf(to)!;
      expect(handDistanceNorm(a, b)!).toBeLessThan(0.6);
      const r = det.update({ dtSec: 0.05, from, to });
      expect(r.passed).toBe(true);
      expect(r.trigger).toBe("hand_touch");
      expect(r.tier).toBe("perfect");
    }
  });

  it("does not count far-apart hands, or a touch outside the centre zone", () => {
    const det = new HandoffDetector();
    det.begin();
    const from = pose({ cx: 555 });
    const to = pose({ cx: 1365 });
    expect(det.update({ dtSec: 0.05, from, to }).passed).toBe(false);
    const det2 = new HandoffDetector();
    det2.begin();
    const f2 = pose({ cx: 250, wrists: [[0.5, -0.3], [0.9, -0.2]] });
    const t2 = pose({ cx: 450, wrists: [[-0.9, -0.2], [-0.5, -0.3]] });
    const r = det2.update({ dtSec: 0.05, from: f2, to: t2 });
    expect(r.handTouch).toBe(false);
  });

  it("step-in requires the incoming runner to dwell in the zone for 0.45 s", () => {
    const det = new HandoffDetector();
    det.begin();
    const to = pose({ cx: 960 });
    let r = det.update({ dtSec: 0.2, from: null, to });
    expect(r.passed).toBe(false);
    r = det.update({ dtSec: 0.2, from: null, to });
    expect(r.passed).toBe(false);
    r = det.update({ dtSec: 0.1, from: null, to });
    expect(r.trigger).toBe("step_in");
    // leaving the zone resets the dwell
    const det2 = new HandoffDetector();
    det2.begin();
    det2.update({ dtSec: 0.3, from: null, to });
    det2.update({ dtSec: 0.1, from: null, to: pose({ cx: 1400 }) });
    expect(det2.update({ dtSec: 0.3, from: null, to }).passed).toBe(false);
  });

  it("wave to grab: raised wrist swung sideways", () => {
    const det = new HandoffDetector();
    det.begin();
    const still = pose({ cx: 1365, wrists: [[-0.5, -0.8], [0.6, 0.3]] });
    expect(det.update({ dtSec: 0.05, from: null, to: still }).passed).toBe(false);
    const swung = pose({ cx: 1365, wrists: [[-0.5, -0.8], [0.75, 0.3]] });
    const r = det.update({ dtSec: 0.05, from: null, to: swung });
    expect(r.trigger).toBe("wave");
  });

  it("keyboard pass triggers immediately", () => {
    const det = new HandoffDetector();
    det.begin();
    const r = det.update({ dtSec: 0.016, from: null, to: null, keyboardPass: true });
    expect(r.trigger).toBe("keyboard");
    expect(r.tier).toBe("perfect");
  });

  it("toddler auto-assist passes at 6.5 s even with nobody tracked (never stalls)", () => {
    const det = new HandoffDetector();
    det.begin();
    const r = run(det, 1000, 0.05, null, null);
    expect(r.passed).toBe(true);
    expect(r.trigger).toBe("auto_assist");
    expect(r.tier).toBe("assisted");
    expect(r.elapsedS).toBeGreaterThanOrEqual(6.5 - 1e-6);
    expect(r.elapsedS).toBeLessThan(6.6);
  });

  it("tiers by time: perfect <= 1.5 s, good <= 3 s, assisted after", () => {
    expect(tierForTime(0.5)).toBe("perfect");
    expect(tierForTime(1.5)).toBe("perfect");
    expect(tierForTime(2.2)).toBe("good");
    expect(tierForTime(3)).toBe("good");
    expect(tierForTime(3.5)).toBe("assisted");
  });

  it("inactive detector never passes", () => {
    const det = new HandoffDetector();
    expect(det.update({ dtSec: 10, from: null, to: null, keyboardPass: true }).passed).toBe(false);
  });
});
