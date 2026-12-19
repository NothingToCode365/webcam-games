import { describe, expect, it } from "vitest";
import { baselineFor, bodyPose } from "../tracking/dodge-test-helpers.ts";
import type { BodySpec } from "../tracking/fixtures.ts";
import { PoseIndex, type StageLandmark } from "../tracking/types.ts";
import { KickInput, kickKey } from "./kick-input.ts";

const DT = 1000 / 30;
const ADULT: BodySpec = { cx: 960, noseY: 150, shoulderY: 250, hipY: 530, kneeY: 760, ankleY: 960, halfWidth: 115 };

function ankleKickPose(k: number): StageLandmark[] {
  const p = bodyPose(ADULT);
  const t = ADULT.hipY - ADULT.shoulderY;
  const i = PoseIndex.rightAnkle;
  p[i] = { ...p[i]!, y: p[i]!.y - 0.7 * k * t };
  return p;
}

function poseKick(input: KickInput, t0: number): { kicks: number; t: number; last: ReturnType<KickInput["update"]> | null } {
  let kicks = 0;
  let t = t0;
  let last: ReturnType<KickInput["update"]> | null = null;
  for (let e = 0; e < 800; e += DT) {
    const k = e < 300 ? Math.sin((Math.PI * e) / 300) : 0;
    last = input.update(ankleKickPose(k), baselineFor(ADULT), t);
    if (last.justKicked) kicks++;
    t += DT;
  }
  return { kicks, t, last };
}

describe("F-7 keyboard mapping", () => {
  it("maps keys", () => {
    expect(kickKey(" ")).toBe("center");
    expect(kickKey("ArrowUp")).toBe("center");
    expect(kickKey("ArrowLeft")).toBe("left");
    expect(kickKey("a")).toBe("left");
    expect(kickKey("ArrowRight")).toBe("right");
    expect(kickKey("D")).toBe("right");
    expect(kickKey("x")).toBeNull();
  });

  it("each press fires exactly once with the right aim", () => {
    const input = new KickInput({ preferKeyboard: true });
    expect(input.update(null, null, 0).justKicked).toBe(false);
    input.keyDown(" ");
    const c = input.update(null, null, 16);
    expect(c).toMatchObject({ justKicked: true, aimDir: 0, source: "keyboard", foot: null });
    expect(c.power01).toBeGreaterThan(0);
    expect(input.update(null, null, 32).justKicked).toBe(false);
    input.keyDown("ArrowLeft");
    expect(input.update(null, null, 48)).toMatchObject({ justKicked: true, aimDir: -1 });
    input.keyDown("d");
    expect(input.update(null, null, 64)).toMatchObject({ justKicked: true, aimDir: 1 });
    input.keyDown("ArrowUp", true);
    expect(input.update(null, null, 80).justKicked).toBe(false);
  });
});

describe("F-7 unified KickInput", () => {
  it("pose kicks drive the state when tracked", () => {
    const input = new KickInput({ difficulty: "family_standard" });
    const r = poseKick(input, 0);
    expect(r.kicks).toBe(1);
    expect(r.last!.source).toBe("pose");
  });

  it("keyboard kick merges while the camera sees a standing player", () => {
    const input = new KickInput({ difficulty: "family_standard" });
    const base = baselineFor(ADULT);
    input.update(bodyPose(ADULT), base, 0);
    input.keyDown("ArrowLeft");
    const s = input.update(bodyPose(ADULT), base, DT);
    expect(s).toMatchObject({ justKicked: true, aimDir: -1, source: "keyboard" });
    expect(input.update(bodyPose(ADULT), base, 2 * DT).justKicked).toBe(false);
  });

  it("keyboard works when the pose is lost after keyboard use", () => {
    const input = new KickInput({});
    input.keyDown("ArrowRight");
    input.update(null, null, 0);
    input.keyDown("ArrowUp");
    expect(input.update(null, null, 16)).toMatchObject({ justKicked: true, aimDir: 0, source: "keyboard" });
  });

  it("preferKeyboard ignores pose kicks", () => {
    const input = new KickInput({ preferKeyboard: true });
    expect(poseKick(input, 0).kicks).toBe(0);
  });

  it("reset clears queued keys", () => {
    const input = new KickInput({ preferKeyboard: true });
    input.keyDown(" ");
    input.reset();
    expect(input.update(null, null, 0).justKicked).toBe(false);
  });
});
