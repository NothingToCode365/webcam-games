import { describe, expect, it } from "vitest";
import { computeStageLayout, insideStage, screenToStage, stageToScreen } from "./layout.ts";

describe("computeStageLayout", () => {
  it("fills a 1920x1080 viewport 1:1", () => {
    expect(computeStageLayout(1920, 1080)).toMatchObject({ scale: 1, offsetX: 0, offsetY: 0, width: 1920, height: 1080 });
  });

  it("pillarboxes a wider viewport", () => {
    const l = computeStageLayout(2560, 1080);
    expect(l.scale).toBe(1);
    expect(l.offsetX).toBe(320);
    expect(l.offsetY).toBe(0);
  });

  it("letterboxes a taller viewport", () => {
    const l = computeStageLayout(1920, 1200);
    expect(l.scale).toBe(1);
    expect(l.offsetX).toBe(0);
    expect(l.offsetY).toBe(60);
  });

  it("scales down for a 1280x720 TV window and up for 4K", () => {
    expect(computeStageLayout(1280, 720).scale).toBeCloseTo(2 / 3, 10);
    expect(computeStageLayout(3840, 2160).scale).toBe(2);
  });

  it("keeps the frame centred on an odd size", () => {
    const l = computeStageLayout(1000, 1000);
    expect(l.width).toBeCloseTo(1000, 8);
    expect(l.offsetX).toBeCloseTo(0, 10);
    expect(l.offsetY).toBeCloseTo((1000 - 562.5) / 2, 10);
  });

  it("returns scale 0 for a zero-size viewport", () => {
    expect(computeStageLayout(0, 500).scale).toBe(0);
    expect(computeStageLayout(-10, 500).scale).toBe(0);
  });
});

describe("coordinate conversion", () => {
  it("maps the frame corners to 0,0 and 1920,1080", () => {
    const l = computeStageLayout(2560, 1440);
    expect(screenToStage(l, 0, 0)).toEqual({ x: 0, y: 0 });
    expect(screenToStage(l, 2560, 1440)).toEqual({ x: 1920, y: 1080 });
  });

  it("accounts for pillarbox bars", () => {
    const l = computeStageLayout(2560, 1080);
    expect(screenToStage(l, 320, 0)).toEqual({ x: 0, y: 0 });
    expect(screenToStage(l, 0, 540)).toEqual({ x: -320, y: 540 });
    expect(insideStage(screenToStage(l, 0, 540))).toBe(false);
    expect(insideStage(screenToStage(l, 1280, 540))).toBe(true);
  });

  it("accounts for letterbox bars and scaling", () => {
    const l = computeStageLayout(960, 1080);
    // scale 0.5, frame 960x540, bars 270 top and bottom
    expect(screenToStage(l, 480, 540)).toEqual({ x: 960, y: 540 });
    expect(screenToStage(l, 0, 0)).toEqual({ x: 0, y: -540 });
  });

  it("round-trips stageToScreen and screenToStage", () => {
    const l = computeStageLayout(1366, 768);
    const s = stageToScreen(l, 333, 777);
    const back = screenToStage(l, s.x, s.y);
    expect(back.x).toBeCloseTo(333, 8);
    expect(back.y).toBeCloseTo(777, 8);
  });

  it("is safe on a zero-size viewport", () => {
    expect(screenToStage(computeStageLayout(0, 0), 10, 10)).toEqual({ x: 0, y: 0 });
  });
});
