import { describe, expect, it } from "vitest";
import { baselineFor, bodyPose } from "../tracking/dodge-test-helpers.ts";
import type { BodySpec } from "../tracking/fixtures.ts";
import { PoseIndex } from "../tracking/types.ts";
import { HurdleInput, hurdleKey } from "./hurdle-input.ts";

const DT = 1000 / 30;
const NEAR: BodySpec = { cx: 960, noseY: 190, shoulderY: 280, hipY: 560, kneeY: 805, ankleY: 1010, halfWidth: 115 };

describe("HurdleInput", () => {
  it("maps keys", () => {
    expect(hurdleKey(" ")).toBe("jump");
    expect(hurdleKey("ArrowUp")).toBe("jump");
    expect(hurdleKey("ArrowRight")).toBe("run");
    expect(hurdleKey("w")).toBe("run");
    expect(hurdleKey("r")).toBe("autoRun");
    expect(hurdleKey("x")).toBeNull();
  });

  it("keyboard jump fires once per press and reports airborne briefly", () => {
    const h = new HurdleInput({ preferKeyboard: true });
    h.keyDown(" ");
    let s = h.update(null, null, 0);
    expect(s.justJumped).toBe(true);
    expect(s.airborne).toBe(true);
    expect(s.source).toBe("keyboard");
    s = h.update(null, null, DT);
    expect(s.justJumped).toBe(false);
    h.keyDown(" ", true);
    expect(h.update(null, null, 2 * DT).justJumped).toBe(false);
    expect(h.update(null, null, 1000).airborne).toBe(false);
    h.keyUp(" ");
    h.keyDown("ArrowUp");
    expect(h.update(null, null, 1100).justJumped).toBe(true);
  });

  it("keyboard run while held and auto-run toggle", () => {
    const h = new HurdleInput({ preferKeyboard: true });
    expect(h.update(null, null, 0).speed01).toBe(0);
    h.keyDown("ArrowRight");
    const s = h.update(null, null, 10);
    expect(s.speed01).toBe(1);
    expect(s.cadenceHz).toBeGreaterThan(0);
    h.keyUp("ArrowRight");
    expect(h.update(null, null, 20).speed01).toBe(0);
    h.keyDown("r");
    h.keyUp("r");
    expect(h.update(null, null, 30).speed01).toBe(1);
    h.keyDown("R");
    expect(h.update(null, null, 40).speed01).toBe(0);
  });

  it("pose drives the state: standing still is idle, a hop sets justJumped", () => {
    const h = new HurdleInput({ difficulty: "family_standard" });
    const base = baselineFor(NEAR);
    const s0 = h.update(bodyPose(NEAR), base, 0);
    expect(s0.source).toBe("pose");
    expect(s0.speed01).toBe(0);
    let jumps = 0;
    for (let e = DT; e <= 600; e += DT) {
      const lift = 0.3 * Math.sin((Math.PI * e) / 500) * 280;
      const p = bodyPose(NEAR).map((l) => ({ ...l, y: l.y - lift }));
      if (h.update(p, base, e).justJumped) jumps++;
    }
    expect(jumps).toBe(1);
  });

  it("pose running reports speed and cadence", () => {
    const h = new HurdleInput({ difficulty: "family_standard" });
    const base = baselineFor(NEAR);
    let s = h.update(bodyPose(NEAR), base, 0);
    for (let e = DT; e <= 4000; e += DT) {
      const p = bodyPose(NEAR);
      const phase = (2 * Math.PI * 1.75 * e) / 1000;
      p[PoseIndex.leftKnee] = { ...p[PoseIndex.leftKnee]!, y: p[PoseIndex.leftKnee]!.y - Math.max(0, Math.sin(phase)) * 84 };
      p[PoseIndex.rightKnee] = { ...p[PoseIndex.rightKnee]!, y: p[PoseIndex.rightKnee]!.y - Math.max(0, -Math.sin(phase)) * 84 };
      s = h.update(p, base, e);
    }
    expect(s.speed01).toBeGreaterThan(0.6);
    expect(s.cadenceHz).toBeGreaterThan(2.5);
  });

  it("keyboard jump merges with pose, and keyboard is the fallback when the pose is lost", () => {
    const h = new HurdleInput({ difficulty: "family_standard" });
    const base = baselineFor(NEAR);
    h.update(bodyPose(NEAR), base, 0);
    h.keyDown(" ");
    expect(h.update(bodyPose(NEAR), base, DT).justJumped).toBe(true);
    h.keyDown("w");
    const lost = h.update(null, base, 2000);
    expect(lost.speed01).toBe(1);
    expect(lost.source).toBe("keyboard");
  });
});
