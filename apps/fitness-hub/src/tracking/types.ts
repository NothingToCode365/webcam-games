/** One normalized pose landmark in camera-image space. x and y are 0..1, origin top-left, not mirrored. */
export interface RawLandmark {
  x: number;
  y: number;
  z: number;
  visibility: number;
}

/** One landmark in mirrored 1920x1080 stage pixels. z keeps MediaPipe's scale (roughly image-width units, negative = closer). */
export interface StageLandmark {
  x: number;
  y: number;
  z: number;
  visibility: number;
}

export type RawPose = readonly RawLandmark[];
export type StagePose = readonly StageLandmark[];

export const POSE_LANDMARK_COUNT = 33;

/** MediaPipe pose landmark indices. Left/right are the person's own sides, not the image's. */
export const PoseIndex = {
  nose: 0,
  leftEyeInner: 1,
  leftEye: 2,
  leftEyeOuter: 3,
  rightEyeInner: 4,
  rightEye: 5,
  rightEyeOuter: 6,
  leftEar: 7,
  rightEar: 8,
  mouthLeft: 9,
  mouthRight: 10,
  leftShoulder: 11,
  rightShoulder: 12,
  leftElbow: 13,
  rightElbow: 14,
  leftWrist: 15,
  rightWrist: 16,
  leftPinky: 17,
  rightPinky: 18,
  leftIndex: 19,
  rightIndex: 20,
  leftThumb: 21,
  rightThumb: 22,
  leftHip: 23,
  rightHip: 24,
  leftKnee: 25,
  rightKnee: 26,
  leftAnkle: 27,
  rightAnkle: 28,
  leftHeel: 29,
  rightHeel: 30,
  leftFootIndex: 31,
  rightFootIndex: 32,
} as const;

export type PoseLandmarkName = keyof typeof PoseIndex;

/** Detector output for one video frame: raw, unmirrored, normalized poses. */
export interface RawPoseFrame {
  timestampMs: number;
  poses: readonly RawPose[];
}

/**
 * Detector interface. MediaPipe implements it; tests and ?pose=fixture use
 * deterministic fakes, so everything downstream is independent of the model.
 */
export interface PoseDetector {
  detect(timestampMs: number): RawPoseFrame;
  close?(): void;
}

/** Below this visibility a landmark is treated as occluded or out of frame. */
export const MIN_VISIBILITY = 0.5;

export function isVisible(l: StageLandmark | RawLandmark | undefined, min = MIN_VISIBILITY): boolean {
  return !!l && l.visibility >= min;
}

/** Midpoint of two landmarks; visibility is the lower of the two. Null if either is missing. */
export function midpoint(a: StageLandmark | undefined, b: StageLandmark | undefined): StageLandmark | null {
  if (!a || !b) return null;
  return {
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
    z: (a.z + b.z) / 2,
    visibility: Math.min(a.visibility, b.visibility),
  };
}

export interface PoseMetrics {
  nose: StageLandmark;
  shoulderMid: StageLandmark;
  hipMid: StageLandmark;
  kneeMid: StageLandmark | null;
  ankleMid: StageLandmark | null;
  /** hipMid.y - shoulderMid.y, px. */
  torsoHeight: number;
  /** Lowest visible body point minus highest visible body point, px. */
  poseHeight: number;
  /** Torso centre x. */
  centerX: number;
  /** Torso centre y. */
  centerY: number;
}

/** Body measurements used by the foreground filter and calibration. Null when the pose lacks 33 landmarks. */
export function poseMetrics(pose: StagePose): PoseMetrics | null {
  if (pose.length < POSE_LANDMARK_COUNT) return null;
  const nose = pose[PoseIndex.nose]!;
  const shoulderMid = midpoint(pose[PoseIndex.leftShoulder], pose[PoseIndex.rightShoulder]);
  const hipMid = midpoint(pose[PoseIndex.leftHip], pose[PoseIndex.rightHip]);
  if (!shoulderMid || !hipMid) return null;
  const kneeMid = midpoint(pose[PoseIndex.leftKnee], pose[PoseIndex.rightKnee]);
  const ankleMid = midpoint(pose[PoseIndex.leftAnkle], pose[PoseIndex.rightAnkle]);
  let top = Infinity;
  let bottom = -Infinity;
  for (const l of pose) {
    if (l.visibility < MIN_VISIBILITY) continue;
    if (l.y < top) top = l.y;
    if (l.y > bottom) bottom = l.y;
  }
  const poseHeight = top === Infinity ? 0 : bottom - top;
  return {
    nose,
    shoulderMid,
    hipMid,
    kneeMid,
    ankleMid,
    torsoHeight: hipMid.y - shoulderMid.y,
    poseHeight,
    centerX: (shoulderMid.x + hipMid.x) / 2,
    centerY: (shoulderMid.y + hipMid.y) / 2,
  };
}
