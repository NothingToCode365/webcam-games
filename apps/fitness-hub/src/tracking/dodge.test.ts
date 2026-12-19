import { describe, expect, it } from "vitest";
import { ADULT, TODDLER, baselineFor, bodyPose, lowerUpper, shiftX } from "./dodge-test-helpers.ts";
import { DodgeController, DodgeInput, KeyboardDodgeAdapter, dodgeKey } from "./dodge.ts";
import type { StageLandmark } from "./types.ts";

const base = baselineFor(ADULT);

function feedPose(c: DodgeController, p: StageLandmark[], t0: number, ms: number) {
  let s = c.update(p, base, t0);
  for (let t = t0 + 33; t <= t0 + ms; t += 33) s = c.update(p, base, t);
  return s;
}

describe("dodgeKey", () => {
  it("maps arrows and WASD-style keys", () => {
    expect(dodgeKey("ArrowLeft")).toBe("left");
    expect(dodgeKey("a")).toBe("left");
    expect(dodgeKey("A")).toBe("left");
    expect(dodgeKey("ArrowRight")).toBe("right");
    expect(dodgeKey("d")).toBe("right");
    expect(dodgeKey("ArrowDown")).toBe("crouch");
    expect(dodgeKey("s")).toBe("crouch");
    expect(dodgeKey("Enter")).toBeNull();
  });
});

describe("DodgeController (pose)", () => {
  it("reports lane and crouch together", () => {
    const c = new DodgeController();
    const p = lowerUpper(shiftX(bodyPose(ADULT), -0.9 * 405), 0.8 * 240);
    const s = feedPose(c, p, 0, 400);
    expect(s).toMatchObject({ lane: 0, crouching: true, tracked: true, source: "pose" });
    expect(s.crouchRatio).toBeCloseTo(0.8, 6);
    expect(s.normalizedX).toBeCloseTo(-0.9, 6);
  });
  it("toddler pose crouches and sidesteps the same way", () => {
    const tb = baselineFor(TODDLER);
    const c = new DodgeController();
    const p = lowerUpper(shiftX(bodyPose(TODDLER), 0.9 * 405), 0.8 * 110);
    let s = c.update(p, tb, 0);
    for (let t = 33; t < 400; t += 33) s = c.update(p, tb, t);
    expect(s.lane).toBe(2);
    expect(s.crouching).toBe(true);
  });
  it("lost pose keeps state and then reports tracked false", () => {
    const c = new DodgeController();
    feedPose(c, shiftX(bodyPose(ADULT), 0.9 * 405), 0, 400);
    const lost = c.update(null, base, 1200);
    expect(lost.lane).toBe(2);
    expect(lost.tracked).toBe(false);
  });
});

describe("KeyboardDodgeAdapter", () => {
  it("3 lanes: starts centre, steps and clamps", () => {
    const k = new KeyboardDodgeAdapter(3);
    expect(k.state.lane).toBe(1);
    k.keyDown("ArrowLeft");
    expect(k.state.lane).toBe(0);
    k.keyDown("ArrowLeft");
    expect(k.state.lane).toBe(0);
    k.keyDown("d");
    k.keyDown("ArrowRight");
    expect(k.state.lane).toBe(2);
    k.keyDown("ArrowRight");
    expect(k.state.lane).toBe(2);
  });
  it("ignores key repeats for lane steps", () => {
    const k = new KeyboardDodgeAdapter(3);
    k.keyDown("ArrowRight");
    k.keyDown("ArrowRight", true);
    expect(k.state.lane).toBe(2);
    const k2 = new KeyboardDodgeAdapter(3);
    k2.keyDown("ArrowLeft");
    k2.keyDown("ArrowLeft", true);
    expect(k2.state.lane).toBe(0);
  });
  it("2 lanes: starts left, right moves to 1", () => {
    const k = new KeyboardDodgeAdapter(2);
    expect(k.state.lane).toBe(0);
    k.keyDown("ArrowRight");
    expect(k.state.lane).toBe(1);
    k.keyDown("a");
    expect(k.state.lane).toBe(0);
  });
  it("crouch is held while down/S is pressed", () => {
    const k = new KeyboardDodgeAdapter(3);
    k.keyDown("ArrowDown");
    expect(k.state.crouching).toBe(true);
    k.keyUp("ArrowDown");
    expect(k.state.crouching).toBe(false);
    k.keyDown("S");
    expect(k.state.crouching).toBe(true);
    k.keyUp("s");
    expect(k.state.crouching).toBe(false);
  });
  it("returns the shared DodgeState shape", () => {
    const s = new KeyboardDodgeAdapter(3).state;
    expect(Object.keys(s).sort()).toEqual(["crouchRatio", "crouching", "lane", "normalizedX", "source", "tracked"]);
    expect(s).toMatchObject({ tracked: true, source: "keyboard" });
  });
  it("ignores unrelated keys", () => {
    const k = new KeyboardDodgeAdapter(3);
    expect(k.keyDown("Enter")).toBe(false);
    expect(k.state.lane).toBe(1);
  });
});

describe("DodgeInput source selection", () => {
  it("uses keyboard when preferKeyboard", () => {
    const i = new DodgeInput({ preferKeyboard: true });
    i.keyDown("ArrowRight", false, 0);
    expect(i.update(bodyPose(ADULT), base, 0)).toMatchObject({ lane: 2, source: "keyboard" });
  });
  it("uses pose when tracked", () => {
    const i = new DodgeInput();
    expect(i.update(bodyPose(ADULT), base, 0).source).toBe("pose");
  });
  it("falls back to keyboard when the pose is lost after a key press", () => {
    const i = new DodgeInput();
    i.keyDown("ArrowLeft", false, 0);
    expect(i.update(null, base, 10)).toMatchObject({ lane: 0, source: "keyboard" });
  });
  it("reports untracked pose state when lost and no key was pressed", () => {
    const i = new DodgeInput();
    expect(i.update(null, base, 10)).toMatchObject({ tracked: false, source: "pose" });
  });
});
