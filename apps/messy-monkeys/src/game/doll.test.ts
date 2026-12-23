import { describe, expect, it } from "vitest";
import {
  armsDownFixture,
  rightArmRaisedFixture,
  skeletonFrom,
  tPoseFixture,
} from "./fixtures.ts";
import { landmarksToPose } from "./doll.ts";

const STAGE = { width: 1600, height: 900 };
const ANGLE_TOLERANCE = 0.02; // radians

function angleDiff(a: number, b: number): number {
  return Math.atan2(Math.sin(a - b), Math.cos(a - b));
}

function expectAngle(actual: number, expected: number): void {
  expect(Math.abs(angleDiff(actual, expected))).toBeLessThan(ANGLE_TOLERANCE);
}

describe("landmarksToPose", () => {
  it("maps an arms-down skeleton to a doll with both arms hanging and the head upright", () => {
    const pose = landmarksToPose(skeletonFrom(armsDownFixture()), STAGE);
    expect(pose).not.toBeNull();
    if (!pose) return;

    expect(pose.torso.x).toBeCloseTo(0.5 * STAGE.width, 3);
    expect(pose.torso.y).toBeCloseTo(0.4 * STAGE.height, 3);
    expectAngle(pose.torso.rotation, 0);
    expectAngle(pose.head.rotation, 0);
    expect(pose.scale).toBeGreaterThan(0);

    for (const arm of [pose.arms.left, pose.arms.right]) {
      expectAngle(arm.upper.rotation, 0);
      expectAngle(arm.forearm.rotation, 0);
      expectAngle(arm.hand.rotation, 0);
    }
    // Screen-right is the child's right shoulder.
    expect(pose.arms.right.upper.x).toBeGreaterThan(pose.arms.left.upper.x);
    expect(pose.arms.right.upper.x).toBeCloseTo(0.58 * STAGE.width, 3);
    expect(pose.arms.left.upper.x).toBeCloseTo(0.42 * STAGE.width, 3);
    expect(pose.arms.right.mirror).toBe(false);
    expect(pose.arms.left.mirror).toBe(true);
  });

  it("maps a raised right arm to a screen-right arm pointing up", () => {
    const pose = landmarksToPose(skeletonFrom(rightArmRaisedFixture()), STAGE);
    expect(pose).not.toBeNull();
    if (!pose) return;

    expectAngle(pose.arms.right.upper.rotation, Math.PI);
    expectAngle(pose.arms.right.forearm.rotation, Math.PI);
    expectAngle(pose.arms.left.upper.rotation, 0);
    expect(pose.arms.right.upper.x).toBeGreaterThan(STAGE.width / 2);
  });

  it("maps a T-pose to arms pointing outward: +90° clockwise on screen-left, -90° on screen-right", () => {
    const pose = landmarksToPose(skeletonFrom(tPoseFixture()), STAGE);
    expect(pose).not.toBeNull();
    if (!pose) return;

    expectAngle(pose.arms.left.upper.rotation, Math.PI / 2);
    expectAngle(pose.arms.left.forearm.rotation, Math.PI / 2);
    expectAngle(pose.arms.right.upper.rotation, -Math.PI / 2);
    expectAngle(pose.arms.right.forearm.rotation, -Math.PI / 2);
  });

  it("keeps the joints attached: forearm starts at the upper arm's elbow, hand at the forearm's wrist", () => {
    const pose = landmarksToPose(skeletonFrom(tPoseFixture()), STAGE);
    expect(pose).not.toBeNull();
    if (!pose) return;
    for (const arm of [pose.arms.left, pose.arms.right]) {
      expect(arm.forearm.x).toBeCloseTo(arm.upper.elbow.x, 6);
      expect(arm.forearm.y).toBeCloseTo(arm.upper.elbow.y, 6);
      expect(arm.hand.x).toBeCloseTo(arm.forearm.wrist.x, 6);
      expect(arm.hand.y).toBeCloseTo(arm.forearm.wrist.y, 6);
    }
  });

  it("sizes the doll from the body and keeps it readable when the body is small", () => {
    const near = landmarksToPose(skeletonFrom(armsDownFixture()), STAGE);
    const far = skeletonFrom(armsDownFixture()).map((p) => ({
      ...p,
      x: 0.5 + (p.x - 0.5) * 0.2,
      y: 0.5 + (p.y - 0.5) * 0.2,
    }));
    const farPose = landmarksToPose(far, STAGE);
    expect(near).not.toBeNull();
    expect(farPose).not.toBeNull();
    if (!near || !farPose) return;
    // Shoulder span 0.16 * 1600 = 256 px over the art's 138 px shoulder span.
    expect(near.scale).toBeCloseTo(256 / 138, 3);
    // Shrunk 5x the body would be unreadable; the floor keeps it large.
    expect(farPose.scale).toBeGreaterThanOrEqual(near.scale * 0.5);
  });

  it("returns null when the skeleton has no usable torso", () => {
    expect(landmarksToPose([], STAGE)).toBeNull();
    const hidden = skeletonFrom(armsDownFixture()).map((p) => ({ ...p, visibility: 0 }));
    expect(landmarksToPose(hidden, STAGE)).toBeNull();
  });
});
