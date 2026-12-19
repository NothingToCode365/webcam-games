import { describe, expect, it } from "vitest";
import { HAND_TUNABLES } from "./config.ts";
import { fixturePerson } from "./fixtures.ts";
import { isTeleport, passesVelocityGate, sampleHand, SliceTracker, sliceThreshold } from "./hands.ts";
import { PoseIndex, type Landmark } from "./types.ts";

/** Pose with the left wrist/index placed at a raw normalized point. */
function poseWithLeftHand(rawX: number, y: number, indexVis = 0.95, wristVis = 0.95): Landmark[] {
  const p = fixturePerson(0, { centreX: 0.5 });
  p[PoseIndex.leftWrist] = { x: rawX, y, z: 0, visibility: wristVis };
  p[PoseIndex.leftIndex] = { x: rawX, y: y - 0.02, z: 0, visibility: indexVis };
  return p;
}
const slots = (p: Landmark[] | null): [Landmark[] | null, Landmark[] | null] => [p, null];

/** Feed a straight horizontal path in stage px; returns frames. */
function runPath(tr: SliceTracker, xs: number[], dtMs = 33) {
  return xs.map((x, i) => tr.update(slots(poseWithLeftHand(1 - x / 1920, 0.5)), i * dtMs));
}

describe("Designer tunables", () => {
  it("uses the exact gameplay-tunables.json values", () => {
    expect(HAND_TUNABLES.arcadeSliceVelocityPxS).toBe(320);
    expect(HAND_TUNABLES.toddlerSliceVelocityPxS).toBe(210);
    expect(HAND_TUNABLES.trailLifetimeMs).toBe(260);
    expect(HAND_TUNABLES.trailMaxWidthPx).toBe(52);
    expect(HAND_TUNABLES.maxHands).toBe(4);
    expect(HAND_TUNABLES.trailColors).toEqual({
      hand_0_left: "#FF5CA8", hand_1_right: "#22D3EE", hand_2_coplay_a: "#FFE033", hand_3_coplay_b: "#4ADE80",
    });
    expect(sliceThreshold("arcade")).toBe(320);
    expect(sliceThreshold("toddler")).toBe(210);
  });
});

describe("hand point selection", () => {
  it("prefers the index tip when visibility is high", () => {
    const s = sampleHand(poseWithLeftHand(0.5, 0.5, 0.95), "left")!;
    expect(s.source).toBe("index");
    expect(s.point.y).toBeCloseTo(0.48 * 1080, 6);
  });
  it("falls back to the wrist when the index tip is not visible (motion blur)", () => {
    const s = sampleHand(poseWithLeftHand(0.5, 0.5, 0.1), "left")!;
    expect(s.source).toBe("wrist");
    expect(s.point.y).toBeCloseTo(0.5 * 1080, 6);
  });
  it("blends between wrist and index at mid visibility", () => {
    const s = sampleHand(poseWithLeftHand(0.5, 0.5, 0.525), "left")!;
    expect(s.source).toBe("blend");
    expect(s.point.y).toBeGreaterThan(0.48 * 1080);
    expect(s.point.y).toBeLessThan(0.5 * 1080);
  });
  it("reports no hand when wrist and index are both poorly visible", () => {
    const p = poseWithLeftHand(0.5, 0.5, 0.1, 0.2);
    expect(sampleHand(p, "left")).toBeNull();
  });
});

describe("velocity gating", () => {
  it("gate compares against the threshold inclusively", () => {
    expect(passesVelocityGate(319, 320)).toBe(false);
    expect(passesVelocityGate(320, 320)).toBe(true);
  });

  // Constant-speed horizontal moves; smoothing converges to the true speed.
  const speeds = (speed: number, mode: "arcade" | "toddler") => {
    const tr = new SliceTracker({ mode, smoothingTauMs: 0 });
    const step = (speed * 33) / 1000;
    const xs = Array.from({ length: 8 }, (_, i) => 400 + i * step);
    return runPath(tr, xs);
  };

  it("a resting hand emits no slice segments", () => {
    const frames = speeds(30, "arcade");
    expect(frames.flatMap((f) => f.segments)).toHaveLength(0);
    expect(frames.at(-1)!.hands[0]!.slicing).toBe(false);
  });
  it("a toddler wave (~260 px/s) slices in toddler mode but not arcade", () => {
    expect(speeds(260, "toddler").flatMap((f) => f.segments).length).toBeGreaterThan(0);
    expect(speeds(260, "arcade").flatMap((f) => f.segments)).toHaveLength(0);
  });
  it("an arcade swipe (~900 px/s) slices in both modes", () => {
    for (const m of ["arcade", "toddler"] as const) {
      const segs = speeds(900, m).flatMap((f) => f.segments);
      expect(segs.length).toBeGreaterThan(0);
      expect(segs[0]!.handId).toBe("hand_0_left");
      expect(segs[0]!.velocityPxS).toBeCloseTo(900, 0);
      expect(segs[0]!.curr.x).toBeGreaterThan(segs[0]!.prev.x);
    }
  });
  it("switching mode changes the threshold", () => {
    const tr = new SliceTracker();
    tr.setMode("toddler");
    expect(tr.sliceVelocityPxS).toBe(210);
  });
});

describe("teleport guard", () => {
  it("flags jumps strictly above the max", () => {
    expect(isTeleport(450, 450)).toBe(false);
    expect(isTeleport(451, 450)).toBe(true);
  });

  it("a large single-frame jump breaks the trail and emits no slice segment", () => {
    const tr = new SliceTracker({ smoothingTauMs: 0 });
    runPath(tr, [300, 340, 380, 420]);
    const f = tr.update(slots(poseWithLeftHand(1 - 1400 / 1920, 0.5)), 4 * 33);
    expect(f.segments).toHaveLength(0);
    const h = f.hands[0]!;
    expect(h.teleported).toBe(true);
    expect(h.trail).toHaveLength(1);
    // the next normal move continues from the new position
    const g = tr.update(slots(poseWithLeftHand(1 - 1440 / 1920, 0.5)), 5 * 33);
    expect(g.segments).toHaveLength(1);
    expect(g.segments[0]!.prev.x).toBeCloseTo(1400, 3);
  });

  it("respects a custom max jump", () => {
    const tr = new SliceTracker({ smoothingTauMs: 0, teleportMaxJumpPx: 100 });
    runPath(tr, [300, 320]);
    const f = tr.update(slots(poseWithLeftHand(1 - 470 / 1920, 0.5)), 66);
    expect(f.hands[0]!.teleported).toBe(true);
    expect(f.segments).toHaveLength(0);
  });

  it("a hand that disappears and returns elsewhere starts a fresh trail", () => {
    const tr = new SliceTracker({ smoothingTauMs: 0 });
    runPath(tr, [300, 330, 360]);
    for (let i = 3; i < 12; i++) tr.update(slots(null), i * 33);
    const f = tr.update(slots(poseWithLeftHand(1 - 380 / 1920, 0.5)), 12 * 33);
    expect(f.segments).toHaveLength(0);
    expect(f.hands[0]!.trail).toHaveLength(1);
  });
});

describe("trail expiration", () => {
  it("drops points older than 260 ms", () => {
    const tr = new SliceTracker({ smoothingTauMs: 0 });
    const frames = [];
    for (let i = 0; i <= 30; i++) frames.push(tr.update(slots(poseWithLeftHand(1 - (300 + i * 5) / 1920, 0.5)), i * 20));
    const trail = frames.at(-1)!.hands[0]!.trail;
    const now = 600;
    expect(trail.length).toBeGreaterThan(0);
    for (const p of trail) expect(now - p.t).toBeLessThan(260);
    expect(trail.length).toBe(13); // ages 0..240 ms
    for (let i = 1; i < trail.length; i++) expect(trail[i]!.t).toBeGreaterThan(trail[i - 1]!.t);
  });

  it("clears the trail after the hand has been gone longer than the gap limit", () => {
    const tr = new SliceTracker({ smoothingTauMs: 0 });
    runPath(tr, [300, 330]);
    let f = tr.update(slots(null), 2 * 33);
    expect(f.hands[0]!.present).toBe(false);
    f = tr.update(slots(null), 33 + 400);
    expect(f.hands[0]!.trail).toHaveLength(0);
  });
});

describe("four hand slots", () => {
  it("always returns the 4 hand ids in order, mapping players to co-play hands", () => {
    const tr = new SliceTracker();
    const f = tr.update([fixturePerson(0, { centreX: 0.7 }), fixturePerson(0, { centreX: 0.3 })], 0);
    expect(f.hands.map((h) => h.id)).toEqual(["hand_0_left", "hand_1_right", "hand_2_coplay_a", "hand_3_coplay_b"]);
    expect(f.hands.map((h) => h.player)).toEqual([0, 0, 1, 1]);
    expect(f.hands.every((h) => h.present)).toBe(true);
  });
  it("player 1 absent leaves co-play hands absent", () => {
    const f = new SliceTracker().update([fixturePerson(0, { centreX: 0.5 }), null], 0);
    expect(f.hands.map((h) => h.present)).toEqual([true, true, false, false]);
  });
});
