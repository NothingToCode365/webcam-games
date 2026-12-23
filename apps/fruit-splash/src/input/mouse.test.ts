import { describe, expect, it } from "vitest";
import { computeStageLayout } from "../layout.ts";
import { MousePointer } from "./mouse.ts";

describe("MousePointer", () => {
  it("starts with no position", () => {
    const m = new MousePointer(computeStageLayout(1920, 1080));
    expect(m.snapshot()).toEqual({ position: null, down: false, hovering: false });
  });

  it("maps viewport pixels to logical stage coordinates", () => {
    const m = new MousePointer(computeStageLayout(1280, 720)); // scale 2/3
    const s = m.move(640, 360, 10);
    expect(s.x).toBeCloseTo(960, 8);
    expect(s.y).toBeCloseTo(540, 8);
    expect(s.t).toBe(10);
    expect(s.inside).toBe(true);
    expect(m.snapshot().hovering).toBe(true);
  });

  it("subtracts the canvas offset and flags points in the letterbox bars", () => {
    const m = new MousePointer(computeStageLayout(1920, 1200)); // 60px bars
    m.setLayout(computeStageLayout(1920, 1200), 100, 50);
    const s = m.move(100, 80, 0); // y=30 in canvas -> above the frame
    expect(s).toMatchObject({ x: 0, y: -30, inside: false });
  });

  it("tracks press, release and leave", () => {
    const m = new MousePointer(computeStageLayout(1920, 1080));
    m.press(10, 20, 1);
    expect(m.snapshot().down).toBe(true);
    m.release();
    expect(m.snapshot().down).toBe(false);
    m.press(10, 20, 2);
    m.leave();
    expect(m.snapshot()).toMatchObject({ down: false, hovering: false });
  });

  it("keeps logical coordinates stable across a resize", () => {
    const m = new MousePointer(computeStageLayout(1920, 1080));
    m.move(960, 540, 0);
    m.setLayout(computeStageLayout(3840, 2160));
    const s = m.move(1920, 1080, 1);
    expect(s.x).toBeCloseTo(960, 8);
    expect(s.y).toBeCloseTo(540, 8);
  });

  it("returns copies so callers cannot mutate internal state", () => {
    const m = new MousePointer(computeStageLayout(1920, 1080));
    m.move(1, 1, 0);
    const snap = m.snapshot();
    snap.position!.x = 999;
    expect(m.snapshot().position!.x).toBe(1);
  });
});
