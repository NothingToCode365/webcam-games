import { describe, expect, it } from "vitest";
import { baselineFor, bodyPose, setVisibility } from "../tracking/dodge-test-helpers.ts";
import type { BodySpec } from "../tracking/fixtures.ts";
import { PoseIndex, type StageLandmark } from "../tracking/types.ts";
import type { CalibrationBaseline } from "../tracking/calibration.ts";
import { DEFAULT_KICK, KickDetector, aimFromSwing, type KickState } from "./kick.ts";

const DT = 1000 / 30;

/** Torso heights from the ticket: 130 px toddler, 280 px adult. */
const TODDLER_130: BodySpec = { cx: 960, noseY: 480, shoulderY: 530, hipY: 660, kneeY: 780, ankleY: 880, halfWidth: 60 };
const ADULT_280: BodySpec = { cx: 960, noseY: 150, shoulderY: 250, hipY: 530, kneeY: 760, ankleY: 960, halfWidth: 115 };

const torsoOf = (b: BodySpec) => b.hipY - b.shoulderY;

interface KickOpts {
  foot?: "left" | "right";
  limb?: "ankle" | "knee" | "wrist";
  /** Peak horizontal swing, torso heights (signed: + right, - left). */
  dx?: number;
  /** Peak upward swing, torso heights. */
  up?: number;
  /** Time from start to peak, ms. */
  swingMs?: number;
  hideAnkles?: boolean;
  hideKnees?: boolean;
}

function idx(limb: "ankle" | "knee" | "wrist", foot: "left" | "right"): number[] {
  if (limb === "ankle") return foot === "left" ? [PoseIndex.leftAnkle, PoseIndex.leftHeel, PoseIndex.leftFootIndex] : [PoseIndex.rightAnkle, PoseIndex.rightHeel, PoseIndex.rightFootIndex];
  if (limb === "knee") return [foot === "left" ? PoseIndex.leftKnee : PoseIndex.rightKnee];
  return [foot === "left" ? PoseIndex.leftWrist : PoseIndex.rightWrist];
}

/** Pose with one limb displaced by (dx, -up) torso heights. */
function swung(b: BodySpec, o: KickOpts, dx: number, up: number): StageLandmark[] {
  let p = bodyPose(b);
  const t = torsoOf(b);
  for (const i of idx(o.limb ?? "ankle", o.foot ?? "right")) p[i] = { ...p[i]!, x: p[i]!.x + dx * t, y: p[i]!.y - up * t };
  if (o.hideAnkles) p = setVisibility(p, [PoseIndex.leftAnkle, PoseIndex.rightAnkle, PoseIndex.leftHeel, PoseIndex.rightHeel, PoseIndex.leftFootIndex, PoseIndex.rightFootIndex], 0.1);
  if (o.hideKnees) p = setVisibility(p, [PoseIndex.leftKnee, PoseIndex.rightKnee], 0.1);
  return p;
}

interface Run {
  kicks: KickState[];
  t: number;
}

function frames(det: KickDetector, base: CalibrationBaseline, t0: number, ms: number, poseAt: (e: number) => StageLandmark[] | null): Run {
  const kicks: KickState[] = [];
  let t = t0;
  for (let e = 0; e < ms; e += DT) {
    const s = det.update(poseAt(e), base, t);
    if (s.justKicked) kicks.push(s);
    t += DT;
  }
  return { kicks, t };
}

/** One kick: swing out to peak (half sine), swing back, then stand. */
function kick(det: KickDetector, b: BodySpec, t0: number, o: KickOpts = {}): Run {
  const base = baselineFor(b);
  const swing = o.swingMs ?? 150;
  const dx = o.dx ?? 0;
  const up = o.up ?? 0.6;
  const total = swing * 2;
  const r = frames(det, base, t0, total + 500, (e) => {
    const k = e < total ? Math.sin((Math.PI * e) / total) : 0;
    return swung(b, o, dx * k, up * k);
  });
  return r;
}

function stand(det: KickDetector, b: BodySpec, t0: number, ms: number, jitter = 0): Run {
  const base = baselineFor(b);
  const t = torsoOf(b);
  let n = 0;
  return frames(det, base, t0, ms, () => {
    const p = bodyPose(b);
    n++;
    for (const i of [PoseIndex.leftAnkle, PoseIndex.rightAnkle, PoseIndex.leftKnee, PoseIndex.rightKnee]) {
      p[i] = { ...p[i]!, x: p[i]!.x + Math.sin(n * 2.3 + i) * jitter * t, y: p[i]!.y + Math.cos(n * 1.7 + i) * jitter * t };
    }
    // slow balance shift of the whole body
    return p.map((l) => ({ ...l, x: l.x + Math.sin(n / 20) * 0.03 * t }));
  });
}

describe("F-7 kick thresholds from Designer's coconut-kick tunables", () => {
  it("converts min_kick_speed_px_s 210 / 320 at the 200 px reference torso", () => {
    expect(DEFAULT_KICK.referenceTorsoPx).toBe(200);
    expect(DEFAULT_KICK.tiers.toddler_easy.minSpeed).toBeCloseTo(210 / 200, 9);
    expect(DEFAULT_KICK.tiers.family_standard.minSpeed).toBeCloseTo(320 / 200, 9);
    expect(DEFAULT_KICK.tiers.toddler_easy.aimAssistConeDeg).toBe(38);
    expect(DEFAULT_KICK.tiers.family_standard.aimAssistConeDeg).toBe(24);
  });

  it("aimFromSwing: sideways swings aim sideways, vertical swings aim centre", () => {
    expect(aimFromSwing(1, 0)).toBeCloseTo(1, 6);
    expect(aimFromSwing(-1, 0)).toBeCloseTo(-1, 6);
    expect(aimFromSwing(0, -1)).toBe(0);
    expect(aimFromSwing(0.1, -1)).toBe(0);
  });
});

describe("F-7 standing still", () => {
  for (const b of [TODDLER_130, ADULT_280]) {
    it("standing still and jitter produce zero kicks (torso " + torsoOf(b) + ")", () => {
      for (const d of ["toddler_easy", "family_standard"] as const) {
        const det = new KickDetector(d);
        expect(stand(det, b, 0, 3000).kicks.length).toBe(0);
        expect(stand(det, b, 3000, 3000, 0.02).kicks.length).toBe(0);
      }
    });
  }

  it("no pose never fires", () => {
    const det = new KickDetector("toddler_easy");
    for (let t = 0; t < 2000; t += DT) expect(det.update(null, baselineFor(ADULT_280), t).justKicked).toBe(false);
  });
});

describe("F-7 ankle kicks", () => {
  it("right ankle kick fires once with foot right; left ankle kick reports foot left", () => {
    const det = new KickDetector("family_standard");
    const r = kick(det, ADULT_280, 0, { foot: "right", up: 0.6 });
    expect(r.kicks.length).toBe(1);
    expect(r.kicks[0]!.foot).toBe("right");
    expect(r.kicks[0]!.limb).toBe("ankle");
    expect(r.kicks[0]!.aimDir).toBe(0);
    const l = kick(det, ADULT_280, r.t, { foot: "left", up: 0.6 });
    expect(l.kicks.length).toBe(1);
    expect(l.kicks[0]!.foot).toBe("left");
  });

  it("sideways swings give aimDir sign and power scales with speed", () => {
    const det = new KickDetector("family_standard");
    const right = kick(det, ADULT_280, 0, { dx: 0.8, up: 0.1 });
    expect(right.kicks.length).toBe(1);
    expect(right.kicks[0]!.aimDir).toBeGreaterThan(0.8);
    const left = kick(det, ADULT_280, right.t, { dx: -0.8, up: 0.1 });
    expect(left.kicks.length).toBe(1);
    expect(left.kicks[0]!.aimDir).toBeLessThan(-0.8);
    const soft = kick(det, ADULT_280, left.t, { up: 0.3, swingMs: 200 });
    const hard = kick(det, ADULT_280, soft.t, { up: 1.2, swingMs: 120 });
    expect(soft.kicks.length).toBe(1);
    expect(hard.kicks.length).toBe(1);
    expect(hard.kicks[0]!.power01).toBeGreaterThan(soft.kicks[0]!.power01);
    for (const k of [...soft.kicks, ...hard.kicks]) {
      expect(k.power01).toBeGreaterThanOrEqual(0);
      expect(k.power01).toBeLessThanOrEqual(1);
    }
  });

  it("refractory lockout: fast repeated swings within the window fire once; follow-through and return never double-fire", () => {
    const det = new KickDetector("family_standard");
    const base = baselineFor(ADULT_280);
    // continuous fast oscillation for 300 ms (< refractory 350 + rearm)
    const r = frames(det, base, 0, 300, (e) => swung(ADULT_280, {}, 0, 0.5 * Math.abs(Math.sin((Math.PI * e) / 100))));
    expect(r.kicks.length).toBe(1);
    // a long single swing with slow return
    const det2 = new KickDetector("toddler_easy");
    const one = kick(det2, ADULT_280, 0, { up: 0.9, swingMs: 250 });
    expect(one.kicks.length).toBe(1);
  });

  it("a second kick after settling fires again", () => {
    const det = new KickDetector("family_standard");
    const a = kick(det, ADULT_280, 0);
    const b = kick(det, ADULT_280, a.t + 300);
    expect(a.kicks.length).toBe(1);
    expect(b.kicks.length).toBe(1);
  });
});

describe("F-7 camera-distance invariance", () => {
  it("the same swing in torso units behaves the same for torso 130 and 280", () => {
    for (const d of ["toddler_easy", "family_standard"] as const) {
      const results = [TODDLER_130, ADULT_280].map((b) => {
        const det = new KickDetector(d);
        return kick(det, b, 0, { dx: 0.5, up: 0.5 }).kicks;
      });
      expect(results[0]!.length).toBe(1);
      expect(results[1]!.length).toBe(1);
      expect(results[0]![0]!.power01).toBeCloseTo(results[1]![0]!.power01, 2);
      expect(results[0]![0]!.aimDir).toBeCloseTo(results[1]![0]!.aimDir, 2);
    }
  });

  it("a swing that is large in pixels but small in toddler torso units... toddler kicks still register", () => {
    const det = new KickDetector("toddler_easy");
    expect(kick(det, TODDLER_130, 0, { up: 0.45 }).kicks.length).toBe(1);
  });
});

describe("F-7 fallbacks when ankles are cropped", () => {
  it("knee lift/swing fires when ankles are hidden", () => {
    const det = new KickDetector("family_standard");
    const r = kick(det, ADULT_280, 0, { limb: "knee", up: 0.45, hideAnkles: true });
    expect(r.kicks.length).toBe(1);
    expect(r.kicks[0]!.limb).toBe("knee");
    expect(r.kicks[0]!.foot).toBe("right");
  });

  it("hidden ankles standing still do not fire", () => {
    const det = new KickDetector("toddler_easy");
    const base = baselineFor(ADULT_280);
    const r = frames(det, base, 0, 2000, () => setVisibility(bodyPose(ADULT_280), [PoseIndex.leftAnkle, PoseIndex.rightAnkle], 0.1));
    expect(r.kicks.length).toBe(0);
  });

  it("wrist swat fires when ankles and knees are hidden", () => {
    const det = new KickDetector("toddler_easy");
    const r = kick(det, ADULT_280, 0, { limb: "wrist", dx: 0.7, up: 0.2, hideAnkles: true, hideKnees: true });
    expect(r.kicks.length).toBe(1);
    expect(r.kicks[0]!.limb).toBe("wrist");
    expect(r.kicks[0]!.aimDir).toBeGreaterThan(0.5);
  });
});

describe("F-7 difficulty", () => {
  it("a gentle swing fires on Toddler Easy but not Family Standard", () => {
    // peak speed of a half-sine swing: A * pi / T. Choose A so speed sits between 1.05 and 1.6 torso/s.
    const o: KickOpts = { up: 0.22, swingMs: 250 };
    const easy = kick(new KickDetector("toddler_easy"), ADULT_280, 0, o);
    const std = kick(new KickDetector("family_standard"), ADULT_280, 0, o);
    expect(easy.kicks.length).toBe(1);
    expect(std.kicks.length).toBe(0);
  });

  it("setDifficulty switches tiers", () => {
    const det = new KickDetector("family_standard");
    det.setDifficulty("toddler_easy");
    expect(det.currentDifficulty).toBe("toddler_easy");
    expect(det.tier.minSpeed).toBeCloseTo(1.05, 6);
  });
});
