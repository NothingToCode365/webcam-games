import { describe, expect, it } from "vitest";
import { rectContains, WAVE_HOLD_CONFIRM_MS, WaveHoldButton } from "./wave-hold.ts";

const rect = { x: 100, y: 100, w: 200, h: 100 };
const inside = [{ x: 150, y: 150, id: "hand_0_left" }];
const outside = [{ x: 50, y: 50, id: "hand_0_left" }];

describe("wave hold", () => {
  it("uses the Designer's 900 ms confirm time", () => {
    expect(WAVE_HOLD_CONFIRM_MS).toBe(900);
  });

  it("rectContains includes edges", () => {
    expect(rectContains(rect, 100, 100)).toBe(true);
    expect(rectContains(rect, 300, 200)).toBe(true);
    expect(rectContains(rect, 301, 200)).toBe(false);
  });

  it("fills progress proportionally while hovered", () => {
    const b = new WaveHoldButton("t", rect);
    expect(b.update(450, inside)).toBe(false);
    expect(b.progress).toBeCloseTo(0.5, 6);
    expect(b.update(225, inside)).toBe(false);
    expect(b.progress).toBeCloseTo(0.75, 6);
  });

  it("confirms once at 900 ms and does not repeat while held", () => {
    const b = new WaveHoldButton("t", rect);
    expect(b.update(899, inside)).toBe(false);
    expect(b.update(1, inside)).toBe(true);
    expect(b.progress).toBe(1);
    expect(b.update(1000, inside)).toBe(false);
  });

  it("resets progress when the hand leaves, and can confirm again after re-entry", () => {
    const b = new WaveHoldButton("t", rect);
    b.update(600, inside);
    b.update(16, outside);
    expect(b.progress).toBe(0);
    b.update(600, inside);
    expect(b.progress).toBeCloseTo(600 / 900, 6);
    expect(b.update(300, inside)).toBe(true);
    b.update(16, outside);
    b.update(900, inside);
    expect(b.progress).toBe(1);
  });

  it("any of several hands can hold", () => {
    const b = new WaveHoldButton("t", rect);
    const pts = [{ x: 0, y: 0, id: "a" }, { x: 200, y: 120, id: "b" }];
    expect(b.update(900, pts)).toBe(true);
  });

  it("a disabled button never fills or confirms", () => {
    const b = new WaveHoldButton("t", rect, { enabled: false });
    expect(b.update(2000, inside)).toBe(false);
    expect(b.progress).toBe(0);
  });
});
