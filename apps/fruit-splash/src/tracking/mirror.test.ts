import { describe, expect, it } from "vitest";
import { mirrorLandmarks, mirrorX, rawToStage, toStage } from "./mirror.ts";

describe("mirroring", () => {
  it("flips x about the centre", () => {
    expect(mirrorX(0.2)).toBeCloseTo(0.8, 10);
    expect(mirrorX(0.5)).toBeCloseTo(0.5, 10);
  });
  it("maps a raw landmark on image-left to stage-right", () => {
    const l = { x: 0.25, y: 0.5, z: 0, visibility: 1 };
    expect(rawToStage(l)).toEqual({ x: 480, y: 540 });
    expect(toStage(l)).toEqual({ x: 1440, y: 540 });
  });
  it("keeps y, z and visibility", () => {
    const [m] = mirrorLandmarks([{ x: 0.1, y: 0.3, z: -0.2, visibility: 0.7 }]);
    expect(m).toMatchObject({ y: 0.3, z: -0.2, visibility: 0.7 });
    expect(m!.x).toBeCloseTo(0.9, 10);
  });
});
