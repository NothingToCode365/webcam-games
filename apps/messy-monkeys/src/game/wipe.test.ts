import { describe, expect, it } from "vitest";
import { DollController } from "./doll-controller.ts";
import { landmarksToPose } from "./doll.ts";
import {
  armsDownFixture,
  rightArmRaisedFixture,
  skeletonFrom,
  tPoseFixture,
} from "./fixtures.ts";
import { mittWipeCircles } from "./wipe.ts";

const STAGE = { width: 1600, height: 900 };
/** wipe_center (78,116) is 86 px below the wrist (78,30) in mitt pixels. */
const WIPE_OFFSET = 86;
const WIPE_RADIUS = 70;

function pose(fixture: ReturnType<typeof armsDownFixture>) {
  const doll = new DollController();
  const frame = doll.update(skeletonFrom(fixture), STAGE);
  if (!frame) throw new Error("no pose");
  return frame.pose;
}

describe("mitt wipe circles", () => {
  it("puts both wipe circles below the wrists when the arms hang down, scaled with the doll", () => {
    const p = pose(armsDownFixture());
    const circles = mittWipeCircles(p);
    for (const side of ["left", "right"] as const) {
      const wrist = p.arms[side].hand;
      expect(circles[side].x).toBeCloseTo(wrist.x, 6);
      expect(circles[side].y).toBeCloseTo(wrist.y + WIPE_OFFSET * p.scale, 6);
      expect(circles[side].radius).toBeCloseTo(WIPE_RADIUS * p.scale, 6);
    }
  });

  it("follows the mitt rotation: a raised right arm puts its wipe circle above the wrist", () => {
    const p = pose(rightArmRaisedFixture());
    const circles = mittWipeCircles(p);
    const wrist = p.arms.right.hand;
    expect(circles.right.x).toBeCloseTo(wrist.x, 6);
    expect(circles.right.y).toBeCloseTo(wrist.y - WIPE_OFFSET * p.scale, 6);
  });

  it("puts the wipe circles outward in a T-pose, right on screen-right and left on screen-left", () => {
    const p = pose(tPoseFixture());
    const circles = mittWipeCircles(p);
    expect(circles.right.x).toBeCloseTo(p.arms.right.hand.x + WIPE_OFFSET * p.scale, 6);
    expect(circles.right.y).toBeCloseTo(p.arms.right.hand.y, 6);
    expect(circles.left.x).toBeCloseTo(p.arms.left.hand.x - WIPE_OFFSET * p.scale, 6);
    expect(circles.left.y).toBeCloseTo(p.arms.left.hand.y, 6);
    expect(circles.right.x).toBeGreaterThan(circles.left.x);
  });

  it("mirrors an off-axis wipe center for the screen-left mitt", () => {
    const p = pose(armsDownFixture());
    // Hypothetical wipe center 20 px to the +x side of the wrist line.
    const mitt = { wrist: { x: 78, y: 30 }, wipe_center: { x: 98, y: 116 }, wipe_radius: 70 };
    const circles = mittWipeCircles(p, mitt);
    expect(circles.right.x).toBeCloseTo(p.arms.right.hand.x + 20 * p.scale, 6);
    expect(circles.left.x).toBeCloseTo(p.arms.left.hand.x - 20 * p.scale, 6);
  });

  it("uses the fitted pose, so the circles follow the on-screen clamp's scale and shift", () => {
    const raw = landmarksToPose(skeletonFrom(rightArmRaisedFixture()), STAGE);
    const fitted = pose(rightArmRaisedFixture());
    expect(raw).not.toBeNull();
    if (!raw) return;
    // The clamp shrinks this pose to fit the stage.
    expect(fitted.scale).toBeLessThan(raw.scale);
    const circle = mittWipeCircles(fitted).right;
    expect(circle.y).toBeCloseTo(fitted.arms.right.hand.y - WIPE_OFFSET * fitted.scale, 6);
    expect(circle.radius).toBeCloseTo(WIPE_RADIUS * fitted.scale, 6);
  });
});
