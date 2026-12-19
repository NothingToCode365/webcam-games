import { describe, expect, it } from "vitest";
import { DEFAULT_PADDING, effectiveHitRadius, segmentHitsCircle, sliceAngle } from "./collision.ts";

const seg = (x1: number, y1: number, x2: number, y2: number) => ({ prev: { x: x1, y: y1 }, curr: { x: x2, y: y2 } });

describe("effective hit radius", () => {
  it("is entity radius + 26 padding + 78 hand radius", () => {
    expect(DEFAULT_PADDING).toEqual({ fruitPaddingPx: 26, handRadiusPx: 78 });
    expect(effectiveHitRadius(100)).toBe(204);
  });
});

describe("swept segment vs circle", () => {
  const fruit = { x: 960, y: 500, radius: 100 }; // effective 204

  it("hits when the segment passes through the fruit", () => {
    expect(segmentHitsCircle(seg(900, 500, 1000, 500), fruit).hit).toBe(true);
  });

  it("detects a fast swipe whose endpoints are both outside but crosses the fruit (no tunneling)", () => {
    const s = seg(300, 500, 1600, 500); // endpoints 660 px away from centre
    expect(Math.hypot(300 - 960, 0)).toBeGreaterThan(204);
    expect(segmentHitsCircle(s, fruit).hit).toBe(true);
  });

  it("misses when the whole segment stays outside the padded radius", () => {
    expect(segmentHitsCircle(seg(300, 200, 1600, 200), fruit).hit).toBe(false); // 300 px above
    expect(segmentHitsCircle(seg(100, 500, 700, 500), fruit).hit).toBe(false); // stops short at 260 px
  });

  it("hits inside the padding ring but outside the sprite radius", () => {
    // 150 px above centre: outside radius 100, inside effective 204
    expect(segmentHitsCircle(seg(900, 350, 1020, 350), fruit).hit).toBe(true);
    // 210 px above: outside effective radius
    expect(segmentHitsCircle(seg(900, 290, 1020, 290), fruit).hit).toBe(false);
  });

  it("uses segment endpoints, not the infinite line", () => {
    expect(segmentHitsCircle(seg(100, 500, 700, 500), fruit).hit).toBe(false);
    expect(segmentHitsCircle(seg(1220, 500, 1800, 500), fruit).hit).toBe(false);
  });

  it("handles a zero-length segment as a point test", () => {
    expect(segmentHitsCircle(seg(960, 700, 960, 700), fruit).hit).toBe(true);
    expect(segmentHitsCircle(seg(960, 705, 960, 705), fruit).hit).toBe(false);
  });

  it("returns the slice angle", () => {
    expect(segmentHitsCircle(seg(0, 0, 10, 0), fruit).angleRad).toBeCloseTo(0, 10);
    expect(segmentHitsCircle(seg(0, 0, 0, 10), fruit).angleRad).toBeCloseTo(Math.PI / 2, 10);
    expect(sliceAngle({ x: 10, y: 10 }, { x: 0, y: 0 })).toBeCloseTo(-Math.PI * 0.75, 10);
  });

  it("accepts custom padding", () => {
    const s = seg(900, 320, 1020, 320); // 180 px above
    expect(segmentHitsCircle(s, fruit).hit).toBe(true);
    expect(segmentHitsCircle(s, fruit, { fruitPaddingPx: 0, handRadiusPx: 0 }).hit).toBe(false);
  });
});
