import { describe, expect, it } from "vitest";
import { DollController } from "./doll-controller.ts";
import {
  armsDownFixture,
  rightArmRaisedFixture,
  skeletonFrom,
} from "./fixtures.ts";

const STAGE = { width: 1600, height: 900 };

describe("doll controller", () => {
  it("shows nothing before the first body, without throwing", () => {
    const doll = new DollController();
    let frame = doll.update(null, STAGE);
    expect(frame).toBeNull();
    expect(() => {
      frame = doll.update(null, STAGE);
    }).not.toThrow();
    expect(frame).toBeNull();
  });

  it("freezes at the last known pose when the tracker returns null", () => {
    const doll = new DollController();
    const seen = doll.update(skeletonFrom(rightArmRaisedFixture()), STAGE);
    expect(seen).not.toBeNull();
    expect(seen?.frozen).toBe(false);

    for (let i = 0; i < 90; i += 1) {
      expect(() => doll.update(null, STAGE)).not.toThrow();
      const lost = doll.update(null, STAGE);
      expect(lost).not.toBeNull();
      expect(lost?.frozen).toBe(true);
      expect(lost?.pose).toEqual(seen?.pose);
    }
  });

  it("resumes from the frozen pose when the body returns", () => {
    const doll = new DollController();
    doll.update(skeletonFrom(rightArmRaisedFixture()), STAGE);
    doll.update(null, STAGE);
    const back = doll.update(skeletonFrom(armsDownFixture()), STAGE);
    expect(back?.frozen).toBe(false);
    expect(back?.pose.arms.right.upper.rotation).toBeCloseTo(0, 2);
  });

});

import { dollBounds } from "./doll.ts";

describe("doll stays on the stage", () => {
  const inside = (frame: NonNullable<ReturnType<DollController["update"]>>, stage = STAGE) => {
    const b = dollBounds(frame.pose);
    return b.minX >= 0 && b.minY >= 0 && b.maxX <= stage.width && b.maxY <= stage.height;
  };

  it("shifts a doll whose raised arm and mitt would leave the top of the stage", () => {
    const doll = new DollController();
    const frame = doll.update(skeletonFrom(rightArmRaisedFixture()), STAGE);
    expect(frame).not.toBeNull();
    if (!frame) return;
    expect(inside(frame)).toBe(true);
    // Angles are untouched by the shift.
    expect(Math.abs(Math.cos(frame.pose.arms.right.upper.rotation) + 1)).toBeLessThan(0.001);
  });

  it("leaves a doll that already fits exactly where the body is", () => {
    const doll = new DollController();
    const small = skeletonFrom(armsDownFixture()).map((p) => ({
      ...p,
      x: 0.5 + (p.x - 0.5) * 0.5,
      y: 0.55 + (p.y - 0.5) * 0.5,
    }));
    const frame = doll.update(small, STAGE);
    expect(frame).not.toBeNull();
    if (!frame) return;
    expect(inside(frame)).toBe(true);
    expect(frame.pose.torso.x).toBeCloseTo(0.5 * STAGE.width, 3);
    expect(frame.pose.torso.y).toBeCloseTo(0.5 * STAGE.height, 3);
  });
});
