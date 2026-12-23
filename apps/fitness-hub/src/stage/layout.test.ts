import { describe, expect, it } from "vitest";
import {
  ACTION_SAFE,
  FLOOR,
  TITLE_SAFE,
  clampRectInside,
  clampToRect,
  computeStageLayout,
  coverMapping,
  depthAtY,
  insideRect,
  insideStage,
  normalizedLandmarkToStage,
  perspectiveScale,
  perspectiveX,
  screenToStage,
  stageToScreen,
  videoPixelToStage,
  yAtDepth,
} from "./layout.ts";

describe("computeStageLayout", () => {
  it("fills a 1920x1080 viewport 1:1", () => {
    expect(computeStageLayout(1920, 1080)).toMatchObject({ scale: 1, offsetX: 0, offsetY: 0, width: 1920, height: 1080 });
  });
  it("pillarboxes a wider viewport", () => {
    expect(computeStageLayout(2560, 1080)).toMatchObject({ scale: 1, offsetX: 320, offsetY: 0 });
  });
  it("letterboxes a taller viewport", () => {
    expect(computeStageLayout(1920, 1200)).toMatchObject({ scale: 1, offsetX: 0, offsetY: 60 });
  });
  it("scales down for 720p and up for 4K", () => {
    expect(computeStageLayout(1280, 720).scale).toBeCloseTo(2 / 3, 10);
    expect(computeStageLayout(3840, 2160).scale).toBe(2);
  });
  it("returns scale 0 for a zero-size viewport", () => {
    expect(computeStageLayout(0, 500).scale).toBe(0);
    expect(computeStageLayout(-10, 500).scale).toBe(0);
  });
});

describe("coordinate conversion", () => {
  it("maps frame corners", () => {
    const l = computeStageLayout(2560, 1440);
    expect(screenToStage(l, 0, 0)).toEqual({ x: 0, y: 0 });
    expect(screenToStage(l, 2560, 1440)).toEqual({ x: 1920, y: 1080 });
  });
  it("accounts for pillarbox bars", () => {
    const l = computeStageLayout(2560, 1080);
    expect(screenToStage(l, 320, 0)).toEqual({ x: 0, y: 0 });
    expect(insideStage(screenToStage(l, 0, 540))).toBe(false);
  });
  it("round-trips", () => {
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

describe("safe margins", () => {
  it("matches the Designer's 5% action safe and title safe", () => {
    expect(ACTION_SAFE).toEqual({ x: 96, y: 54, w: 1728, h: 972 });
    expect(TITLE_SAFE).toEqual({ x: 192, y: 108, w: 1536, h: 864 });
  });
  it("detects points inside a safe rect", () => {
    expect(insideRect({ x: 96, y: 54 }, ACTION_SAFE)).toBe(true);
    expect(insideRect({ x: 95, y: 54 }, ACTION_SAFE)).toBe(false);
    expect(insideRect({ x: 1824, y: 1026 }, ACTION_SAFE)).toBe(true);
    expect(insideRect({ x: 1825, y: 1026 }, ACTION_SAFE)).toBe(false);
  });
  it("clamps points into the safe rect", () => {
    expect(clampToRect({ x: 0, y: 2000 }, ACTION_SAFE)).toEqual({ x: 96, y: 1026 });
    expect(clampToRect({ x: 500, y: 500 }, ACTION_SAFE)).toEqual({ x: 500, y: 500 });
  });
  it("clamps a HUD rect inside the safe rect", () => {
    expect(clampRectInside({ x: 0, y: 0, w: 200, h: 80 }, ACTION_SAFE)).toEqual({ x: 96, y: 54, w: 200, h: 80 });
    expect(clampRectInside({ x: 1900, y: 1050, w: 200, h: 80 }, ACTION_SAFE)).toEqual({ x: 1624, y: 946, w: 200, h: 80 });
    expect(clampRectInside({ x: 300, y: 300, w: 200, h: 80 }, ACTION_SAFE)).toEqual({ x: 300, y: 300, w: 200, h: 80 });
  });
});

describe("floor perspective", () => {
  it("uses the kits' vanishing point (960, 560)", () => {
    expect(FLOOR.vanishingPoint).toEqual({ x: 960, y: 560 });
  });
  it("depth is 0 at the horizon and 1 at the near edge", () => {
    expect(depthAtY(560)).toBe(0);
    expect(depthAtY(1080)).toBe(1);
    expect(depthAtY(820)).toBeCloseTo(0.5, 10);
    expect(yAtDepth(0.5)).toBeCloseTo(820, 10);
  });
  it("projects lane edges to the kit's far-edge positions", () => {
    // Jungle Dodge: lane edges at y=1080 are 150, 690, 1230, 1770; at far edge y=640 about 835.4, 918.5, 1001.5, 1084.6
    const expected = [835.4, 918.5, 1001.5, 1084.6];
    [150, 690, 1230, 1770].forEach((xNear, i) => {
      expect(perspectiveX(xNear, 640)).toBeCloseTo(expected[i], 1);
    });
  });
  it("converges on the vanishing point", () => {
    expect(perspectiveX(150, 560)).toBe(960);
  });
  it("scales floor objects with depth and never goes negative", () => {
    expect(perspectiveScale(1080)).toBe(1);
    expect(perspectiveScale(820)).toBeCloseTo(0.5, 10);
    expect(perspectiveScale(400)).toBe(0);
  });
});

describe("camera frame to stage mapping", () => {
  it("maps a 16:9 frame 1:1 onto the stage, mirrored", () => {
    const m = coverMapping(1280, 720);
    expect(m.scale).toBe(1.5);
    expect(m.offsetX).toBeCloseTo(0, 10);
    expect(m.offsetY).toBeCloseTo(0, 10);
    expect(normalizedLandmarkToStage(m, 0, 0)).toEqual({ x: 1920, y: 0 });
    expect(normalizedLandmarkToStage(m, 1, 1)).toEqual({ x: 0, y: 1080 });
    expect(normalizedLandmarkToStage(m, 0.5, 0.5)).toEqual({ x: 960, y: 540 });
  });
  it("crops a 4:3 frame top and bottom under cover", () => {
    const m = coverMapping(640, 480);
    expect(m.scale).toBe(3);
    expect(m.offsetY).toBeCloseTo((1080 - 1440) / 2, 10);
    expect(videoPixelToStage(m, 320, 240)).toEqual({ x: 960, y: 540 });
    // top of the 4:3 frame is cropped above the stage
    expect(videoPixelToStage(m, 0, 0).y).toBeCloseTo(-180, 10);
  });
  it("crops a wider-than-16:9 frame left and right", () => {
    const m = coverMapping(2000, 1000, false);
    expect(m.scale).toBeCloseTo(1.08, 10);
    expect(m.offsetX).toBeLessThan(0);
    expect(videoPixelToStage(m, 1000, 500).x).toBeCloseTo(960, 8);
  });
  it("is safe for a zero-size frame", () => {
    expect(coverMapping(0, 0).scale).toBe(0);
  });
});
