/** One normalized pose landmark in image space. x and y are 0–1, origin top-left. */
export interface Landmark {
  x: number;
  y: number;
  z: number;
  visibility: number;
}

/** A full 33-point pose, already mirrored into screen space and smoothed. */
export interface Skeleton {
  landmarks: readonly Landmark[];
}

/** What a pose detector returns before mirroring or smoothing. */
export interface RawPose {
  landmarks: readonly Landmark[] | null;
}

/**
 * Thin pose detector. Implementations wrap MediaPipe; tests pass a fake.
 * A missing body is `{ landmarks: null }` or an empty list, not a throw.
 */
export interface PoseDetector {
  detect(timestampMs: number): RawPose;
}

export const POSE_LANDMARK_COUNT = 33;

/** MediaPipe pose indices. Right/left are the child's, not the image's. */
export const PoseIndex = {
  nose: 0,
  leftElbow: 13,
  rightElbow: 14,
  leftWrist: 15,
  rightWrist: 16,
  leftShoulder: 11,
  rightShoulder: 12,
  leftHip: 23,
  rightHip: 24,
} as const;
