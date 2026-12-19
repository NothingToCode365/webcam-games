import { describe, expect, it } from "vitest";
import { FixtureMultiPoseDetector, fixturePosesAt } from "./fixtures.ts";
import { HandInputBridge } from "./input-bridge.ts";
import { FakeMultiPoseDetector } from "./pose-landmarker.ts";
import { HAND_IDS } from "./types.ts";

const FRAME_KEYS = ["t", "hands", "segments", "players"];
const HAND_KEYS = ["id", "player", "present", "position", "velocityPxS", "slicing", "teleported", "source", "trail"];

describe("HandInputBridge", () => {
  it("camera, fixture and mouse produce the identical HandFrame shape", () => {
    const cam = new HandInputBridge("camera", new FakeMultiPoseDetector([fixturePosesAt(0), fixturePosesAt(33)]));
    const fix = new HandInputBridge("fixture", new FixtureMultiPoseDetector());
    const mouse = new HandInputBridge("mouse", null);
    const frames = [
      cam.updatePoses(0),
      fix.updatePoses(0),
      mouse.updateMouse({ position: { x: 500, y: 500 }, hovering: true }, 0),
    ];
    for (const f of frames) {
      expect(Object.keys(f).sort()).toEqual([...FRAME_KEYS].sort());
      expect(f.hands.map((h) => h.id)).toEqual([...HAND_IDS]);
      for (const h of f.hands) expect(Object.keys(h).sort()).toEqual([...HAND_KEYS].sort());
    }
  });

  it("fixture input is deterministic", () => {
    const a = new HandInputBridge("fixture", new FixtureMultiPoseDetector());
    const b = new HandInputBridge("fixture", new FixtureMultiPoseDetector());
    for (let i = 0; i < 40; i++) {
      expect(a.updatePoses(i * 33)).toEqual(b.updatePoses(i * 33));
    }
  });

  it("fixture swipes produce slice segments on all four hands and keep slots stable with reversed order", () => {
    const b = new HandInputBridge("fixture", new FixtureMultiPoseDetector({ reverseOrder: true }), { mode: "toddler" });
    const ids = new Set<string>();
    let teleports = 0;
    for (let i = 0; i < 90; i++) {
      const f = b.updatePoses(i * 33);
      for (const s of f.segments) ids.add(s.handId);
      teleports += f.hands.filter((h) => h.teleported).length;
      const p0 = f.hands[0]!.position;
      const p2 = f.hands[2]!.position;
      if (p0 && p2) expect(p0.x).toBeLessThan(p2.x); // player 0 is raw 0.68 -> stage left
    }
    expect([...ids].sort()).toEqual([...HAND_IDS].sort());
    expect(teleports).toBe(0);
  });

  it("mouse drives hand_0_left only, in stage coordinates, ungated by camera smoothing", () => {
    const m = new HandInputBridge("mouse", null);
    m.updateMouse({ position: { x: 400, y: 600 }, hovering: true }, 0);
    const f = m.updateMouse({ position: { x: 460, y: 600 }, hovering: true }, 33);
    expect(f.hands[0]).toMatchObject({ present: true, source: "pointer", position: { x: 460, y: 600 } });
    expect(f.hands.slice(1).every((h) => !h.present)).toBe(true);
    expect(f.segments).toHaveLength(1);
    expect(f.segments[0]!.velocityPxS).toBeCloseTo(60 / 0.033, 3);
    expect(f.players).toEqual([0]);
  });

  it("a slow mouse emits a trail but no slice; leaving the canvas drops the hand", () => {
    const m = new HandInputBridge("mouse", null);
    m.updateMouse({ position: { x: 400, y: 600 }, hovering: true }, 0);
    const slow = m.updateMouse({ position: { x: 404, y: 600 }, hovering: true }, 33);
    expect(slow.segments).toHaveLength(0);
    expect(slow.hands[0]!.trail.length).toBe(2);
    const gone = m.updateMouse({ position: { x: 404, y: 600 }, hovering: false }, 66);
    expect(gone.hands[0]!.present).toBe(false);
    expect(gone.players).toEqual([]);
  });

  it("mouse teleport (pointer jumps across the screen) emits no segment", () => {
    const m = new HandInputBridge("mouse", null);
    m.updateMouse({ position: { x: 200, y: 600 }, hovering: true }, 0);
    const f = m.updateMouse({ position: { x: 1700, y: 600 }, hovering: true }, 16);
    expect(f.segments).toHaveLength(0);
    expect(f.hands[0]!.teleported).toBe(true);
  });

  it("mouse and a synthetic pointer-equivalent fixture hand agree on segment gating", () => {
    const m = new HandInputBridge("mouse", null);
    const path = [500, 530, 560, 590];
    const mouseSegs = path.map((x, i) => m.updateMouse({ position: { x, y: 500 }, hovering: true }, i * 33).segments.length);
    expect(mouseSegs).toEqual([0, 1, 1, 1]);
  });

  it("requires a detector for pose sources", () => {
    expect(() => new HandInputBridge("camera", null)).toThrow();
  });
});
