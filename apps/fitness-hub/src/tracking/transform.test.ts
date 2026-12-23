import { describe, expect, it } from "vitest";
import { coverMapping } from "../stage/layout.ts";
import { ADULT_STANDING, makeRawPose } from "./fixtures.ts";
import { FakePoseDetector } from "./pose-landmarker.ts";
import { mappingForFrame, rawFrameToStage, rawPoseToStage, stageToNormalized } from "./transform.ts";
import { POSE_LANDMARK_COUNT, PoseIndex, poseMetrics, type RawLandmark } from "./types.ts";

/** Raw pose where landmark i sits at normalized (i/40, i/50). */
function rampPose(): RawLandmark[] {
  return Array.from({ length: 33 }, (_, i) => ({ x: i / 40, y: i / 50, z: i / 100, visibility: i % 2 ? 0.9 : 0.3 }));
}

describe("PoseIndex", () => {
  it("names all 33 landmarks with the MediaPipe indices", () => {
    expect(Object.keys(PoseIndex)).toHaveLength(POSE_LANDMARK_COUNT);
    expect(new Set(Object.values(PoseIndex)).size).toBe(33);
    expect(PoseIndex.nose).toBe(0);
    expect([PoseIndex.leftShoulder, PoseIndex.rightShoulder]).toEqual([11, 12]);
    expect([PoseIndex.leftElbow, PoseIndex.rightElbow]).toEqual([13, 14]);
    expect([PoseIndex.leftWrist, PoseIndex.rightWrist]).toEqual([15, 16]);
    expect([PoseIndex.leftHip, PoseIndex.rightHip]).toEqual([23, 24]);
    expect([PoseIndex.leftKnee, PoseIndex.rightKnee]).toEqual([25, 26]);
    expect([PoseIndex.leftAnkle, PoseIndex.rightAnkle]).toEqual([27, 28]);
    expect([PoseIndex.leftHeel, PoseIndex.rightHeel]).toEqual([29, 30]);
    expect([PoseIndex.leftFootIndex, PoseIndex.rightFootIndex]).toEqual([31, 32]);
  });
});

describe("raw pose -> stage", () => {
  const m = coverMapping(1280, 720, true);

  it("maps and mirrors every one of the 33 landmarks, preserving visibility", () => {
    const raw = rampPose();
    const stage = rawPoseToStage(m, raw)!;
    expect(stage).toHaveLength(33);
    raw.forEach((l, i) => {
      expect(stage[i]!.x).toBeCloseTo(1920 - l.x * 1920, 6);
      expect(stage[i]!.y).toBeCloseTo(l.y * 1080, 6);
      expect(stage[i]!.visibility).toBe(l.visibility);
    });
  });

  it("puts a landmark on the image's left onto the right of the mirrored stage", () => {
    const raw = rampPose();
    raw[PoseIndex.nose] = { x: 0.25, y: 0.5, z: 0, visibility: 1 };
    const stage = rawPoseToStage(m, raw)!;
    expect(stage[PoseIndex.nose]!.x).toBeCloseTo(1440, 6);
    expect(stage[PoseIndex.nose]!.y).toBeCloseTo(540, 6);
  });

  it("can skip mirroring", () => {
    const stage = rawPoseToStage(coverMapping(1280, 720, false), rampPose())!;
    expect(stage[4]!.x).toBeCloseTo((4 / 40) * 1920, 6);
  });

  it("accounts for cover cropping of a 4:3 frame", () => {
    const m43 = coverMapping(640, 480, true);
    const raw = rampPose();
    raw[0] = { x: 0.5, y: 0, z: 0, visibility: 1 };
    const s = rawPoseToStage(m43, raw)!;
    expect(s[0]!.x).toBeCloseTo(960, 6);
    expect(s[0]!.y).toBeCloseTo(-180, 6);
  });

  it("round-trips stage -> normalized -> stage (fixture authoring)", () => {
    const n = stageToNormalized(m, 700, 300);
    const s = rawPoseToStage(m, Array.from({ length: 33 }, () => ({ ...n, z: 0, visibility: 1 })))!;
    expect(s[0]!.x).toBeCloseTo(700, 6);
    expect(s[0]!.y).toBeCloseTo(300, 6);
  });

  it("drops poses without 33 landmarks", () => {
    expect(rawPoseToStage(m, rampPose().slice(0, 20))).toBeNull();
    const frame = { timestampMs: 0, poses: [rampPose(), rampPose().slice(0, 5)] };
    expect(rawFrameToStage(m, frame)).toHaveLength(1);
  });

  it("falls back to 1280x720 when the video has no size yet", () => {
    expect(mappingForFrame(0, 0)).toEqual(coverMapping(1280, 720, true));
  });

  it("fixture bodies land at their authored stage positions with correct metrics", () => {
    const s = rawPoseToStage(m, makeRawPose(ADULT_STANDING))!;
    const metrics = poseMetrics(s)!;
    expect(metrics.nose.y).toBeCloseTo(ADULT_STANDING.noseY, 6);
    expect(metrics.torsoHeight).toBeCloseTo(ADULT_STANDING.hipY - ADULT_STANDING.shoulderY, 6);
    expect(metrics.centerX).toBeCloseTo(ADULT_STANDING.cx, 6);
  });
});

describe("FakePoseDetector", () => {
  it("replays frames in order and repeats the last", () => {
    const d = new FakePoseDetector([[rampPose()], []]);
    expect(d.detect(0).poses).toHaveLength(1);
    expect(d.detect(33).poses).toHaveLength(0);
    expect(d.detect(66).poses).toHaveLength(0);
    expect(d.detect(99).timestampMs).toBe(99);
  });
});
