import { mirrorLandmarks } from "./mirror.ts";
import { LandmarkSmoother } from "./smooth.ts";
import { PoseIndex, type Landmark, type PoseDetector, type Skeleton } from "./types.ts";

/** Torso points that mean a person is actually in frame, not a blank detection. */
const TORSO = [
  PoseIndex.leftShoulder,
  PoseIndex.rightShoulder,
  PoseIndex.leftHip,
  PoseIndex.rightHip,
] as const;

const MIN_VISIBILITY = 0.5;

function visibleBody(landmarks: readonly Landmark[] | null): readonly Landmark[] | null {
  if (!landmarks || landmarks.length === 0) return null;
  const present = TORSO.some((index) => (landmarks[index]?.visibility ?? 0) >= MIN_VISIBILITY);
  return present ? landmarks : null;
}

/**
 * Turns a pose detector into the latest smoothed, mirrored skeleton.
 * No body, an empty detection, or a detector failure yields null. Never throws.
 */
export class PoseTracker {
  private skeleton: Skeleton | null = null;
  private readonly smoother = new LandmarkSmoother();
  private readonly detector: PoseDetector;

  constructor(detector: PoseDetector) {
    this.detector = detector;
  }

  latest(): Skeleton | null {
    return this.skeleton;
  }

  update(timestampMs: number): Skeleton | null {
    let landmarks: readonly Landmark[] | null;
    try {
      landmarks = visibleBody(this.detector.detect(timestampMs).landmarks);
    } catch {
      landmarks = null;
    }
    if (!landmarks) {
      this.smoother.reset();
      this.skeleton = null;
      return null;
    }
    this.skeleton = {
      landmarks: this.smoother.smooth(mirrorLandmarks(landmarks), timestampMs),
    };
    return this.skeleton;
  }
}
