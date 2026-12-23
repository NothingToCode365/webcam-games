import { describe, expect, it } from "vitest";
import { raisedRightWristPose } from "./fixtures.ts";
import { mirrorLandmarks } from "./mirror.ts";
import { PoseIndex } from "./types.ts";

describe("mirroring", () => {
  it("maps a raised right wrist to screen-right", () => {
    const pose = raisedRightWristPose();
    const right = pose[PoseIndex.rightWrist];
    const left = pose[PoseIndex.leftWrist];

    // The fixture really is the child's right hand, raised, on the camera's left.
    expect(right.x).toBeLessThan(0.5);
    expect(right.y).toBeLessThan(pose[PoseIndex.rightShoulder].y);

    const mirrored = mirrorLandmarks(pose);
    const screenRight = mirrored[PoseIndex.rightWrist];
    const screenLeft = mirrored[PoseIndex.leftWrist];

    expect(screenRight.x).toBeGreaterThan(0.5);
    expect(screenRight.x).toBeCloseTo(1 - right.x);
    expect(screenRight.y).toBe(right.y);
    expect(screenRight.x).toBeGreaterThan(screenLeft.x);
    expect(screenLeft.x).toBeCloseTo(1 - left.x);
  });
});
