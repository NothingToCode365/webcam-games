import { describe, expect, it } from "vitest";
import { readGestures } from "./gestures.ts";
import { POSE_LANDMARK_COUNT, type Landmark } from "../tracking/types.ts";

function body(wrists: { lx: number; ly: number; rx: number; ry: number }): Landmark[] {
  const lm: Landmark[] = Array.from({ length: POSE_LANDMARK_COUNT }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 1 }));
  lm[0] = { x: 0.5, y: 0.25, z: 0, visibility: 1 };
  lm[11] = { x: 0.42, y: 0.4, z: 0, visibility: 1 };
  lm[12] = { x: 0.58, y: 0.4, z: 0, visibility: 1 };
  lm[15] = { x: wrists.lx, y: wrists.ly, z: 0, visibility: 1 };
  lm[16] = { x: wrists.rx, y: wrists.ry, z: 0, visibility: 1 };
  return lm;
}

describe("readGestures", () => {
  it("arms out wide: wrists outside the shoulders near shoulder height", () => {
    const g = readGestures(body({ lx: 0.2, ly: 0.4, rx: 0.8, ry: 0.42 }));
    expect(g.armsOut).toBe(true);
    expect(g.handsUp).toBe(false);
    expect(g.tracked).toBe(true);
  });
  it("arms down is not arms out", () => {
    expect(readGestures(body({ lx: 0.4, ly: 0.7, rx: 0.6, ry: 0.7 })).armsOut).toBe(false);
  });
  it("hands above head: both wrists above the nose", () => {
    const g = readGestures(body({ lx: 0.4, ly: 0.1, rx: 0.6, ry: 0.1 }));
    expect(g.handsUp).toBe(true);
    expect(g.armsOut).toBe(false);
  });
  it("no skeleton is untracked", () => {
    expect(readGestures(null)).toEqual({ armsOut: false, handsUp: false, tracked: false });
  });
});
