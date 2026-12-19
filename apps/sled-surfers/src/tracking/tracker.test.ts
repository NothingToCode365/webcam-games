import { describe, expect, it } from "vitest";
import { raisedRightWristPose } from "./fixtures.ts";
import { PoseTracker } from "./tracker.ts";
import {
  POSE_LANDMARK_COUNT,
  PoseIndex,
  type Landmark,
  type PoseDetector,
  type Skeleton,
} from "./types.ts";

function invisiblePose(): Landmark[] {
  return Array.from({ length: POSE_LANDMARK_COUNT }, () => ({
    x: 0.2,
    y: 0.2,
    z: 0,
    visibility: 0,
  }));
}

describe("tracker adapter", () => {
  it("yields a null skeleton when no body is visible, without throwing", () => {
    const samples: Array<Landmark[] | null> = [null, [], invisiblePose()];
    let index = 0;
    const detector: PoseDetector = {
      detect() {
        const landmarks = samples[index] ?? null;
        index += 1;
        return { landmarks };
      },
    };
    const tracker = new PoseTracker(detector);

    for (let step = 0; step < samples.length; step += 1) {
      let skeleton: Skeleton | null = { landmarks: [] };
      expect(() => {
        skeleton = tracker.update(step * 33);
      }).not.toThrow();
      expect(skeleton).toBeNull();
      expect(tracker.latest()).toBeNull();
    }
  });

  it("does not throw when the detector throws, and still yields null", () => {
    const detector: PoseDetector = {
      detect() {
        throw new Error("pose backend unavailable");
      },
    };
    const tracker = new PoseTracker(detector);
    let skeleton: Skeleton | null = { landmarks: [] };
    expect(() => {
      skeleton = tracker.update(0);
    }).not.toThrow();
    expect(skeleton).toBeNull();
    expect(tracker.latest()).toBeNull();
  });

  it("mirrors a raised right wrist onto screen-right", () => {
    const detector: PoseDetector = {
      detect: () => ({ landmarks: raisedRightWristPose() }),
    };
    const tracker = new PoseTracker(detector);
    const skeleton = tracker.update(0);
    expect(skeleton).not.toBeNull();
    const wrist = skeleton?.landmarks[PoseIndex.rightWrist];
    expect(wrist?.x).toBeGreaterThan(0.5);
    expect(wrist?.y).toBeCloseTo(0.22);
  });
});
