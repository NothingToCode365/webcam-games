import { POSE_LANDMARK_COUNT, type Landmark } from "../tracking/types.ts";

/**
 * Doll fixtures are already mirrored into screen space, as the tracker
 * delivers them: the child's right side is on screen-right (large x).
 */
export const DollIndex = {
  nose: 0,
  leftEar: 7,
  rightEar: 8,
  leftShoulder: 11,
  rightShoulder: 12,
  leftElbow: 13,
  rightElbow: 14,
  leftWrist: 15,
  rightWrist: 16,
  leftHip: 23,
  rightHip: 24,
} as const;

type Point = readonly [number, number];

export interface DollFixture {
  nose: Point;
  leftEar: Point;
  rightEar: Point;
  leftShoulder: Point;
  rightShoulder: Point;
  leftElbow: Point;
  rightElbow: Point;
  leftWrist: Point;
  rightWrist: Point;
  leftHip: Point;
  rightHip: Point;
}

export function skeletonFrom(fixture: DollFixture): Landmark[] {
  const pose: Landmark[] = Array.from({ length: POSE_LANDMARK_COUNT }, () => ({
    x: 0.5,
    y: 0.5,
    z: 0,
    visibility: 1,
  }));
  for (const key of Object.keys(DollIndex) as Array<keyof typeof DollIndex>) {
    const [x, y] = fixture[key];
    pose[DollIndex[key]] = { x, y, z: 0, visibility: 1 };
  }
  return pose;
}

const HEAD = {
  nose: [0.5, 0.27],
  leftEar: [0.465, 0.28],
  rightEar: [0.535, 0.28],
} as const;

const TORSO = {
  leftShoulder: [0.42, 0.4],
  rightShoulder: [0.58, 0.4],
  leftHip: [0.45, 0.68],
  rightHip: [0.55, 0.68],
} as const;

/** Both arms hang straight down. */
export function armsDownFixture(): DollFixture {
  return {
    ...HEAD,
    ...TORSO,
    leftElbow: [0.42, 0.53],
    leftWrist: [0.42, 0.66],
    rightElbow: [0.58, 0.53],
    rightWrist: [0.58, 0.66],
  };
}

/** Child's right arm (screen-right) raised straight up; left arm hangs down. */
export function rightArmRaisedFixture(): DollFixture {
  return {
    ...HEAD,
    ...TORSO,
    leftElbow: [0.42, 0.53],
    leftWrist: [0.42, 0.66],
    rightElbow: [0.58, 0.27],
    rightWrist: [0.58, 0.14],
  };
}

/** Both arms straight out sideways. */
export function tPoseFixture(): DollFixture {
  return {
    ...HEAD,
    ...TORSO,
    leftElbow: [0.31, 0.4],
    leftWrist: [0.2, 0.4],
    rightElbow: [0.69, 0.4],
    rightWrist: [0.8, 0.4],
  };
}
