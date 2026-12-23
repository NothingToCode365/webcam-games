import { coverMapping, normalizedLandmarkToStage, type CoverMapping } from "../stage/layout.ts";
import { POSE_LANDMARK_COUNT, type RawPose, type RawPoseFrame, type StageLandmark, type StagePose } from "./types.ts";

/** Camera frame size assumed until the video reports its real size. */
export const DEFAULT_FRAME = { width: 1280, height: 720 };

export function mappingForFrame(videoWidth: number, videoHeight: number, mirrored = true): CoverMapping {
  const w = videoWidth > 0 ? videoWidth : DEFAULT_FRAME.width;
  const h = videoHeight > 0 ? videoHeight : DEFAULT_FRAME.height;
  return coverMapping(w, h, mirrored);
}

/**
 * Raw normalized landmark -> mirrored stage landmark.
 * z is scaled by the same cover factor and expressed in stage pixels per image width,
 * so depth stays comparable across camera resolutions. Visibility is preserved.
 */
export function rawLandmarkToStage(m: CoverMapping, l: { x: number; y: number; z: number; visibility: number }): StageLandmark {
  const p = normalizedLandmarkToStage(m, l.x, l.y);
  return { x: p.x, y: p.y, z: l.z * m.sourceWidth * m.scale, visibility: l.visibility };
}

/** Map one raw pose. Poses without all 33 landmarks are dropped (returned as null). */
export function rawPoseToStage(m: CoverMapping, pose: RawPose): StagePose | null {
  if (pose.length < POSE_LANDMARK_COUNT) return null;
  return pose.map((l) => rawLandmarkToStage(m, l));
}

/** Map every complete pose in a detector frame. */
export function rawFrameToStage(m: CoverMapping, frame: RawPoseFrame): StagePose[] {
  const out: StagePose[] = [];
  for (const pose of frame.poses) {
    const s = rawPoseToStage(m, pose);
    if (s) out.push(s);
  }
  return out;
}

/** Stage -> raw normalized (inverse of rawLandmarkToStage for x/y). Used to author fixtures in stage pixels. */
export function stageToNormalized(m: CoverMapping, x: number, y: number): { x: number; y: number } {
  if (m.scale <= 0) return { x: 0, y: 0 };
  const unmirroredX = m.mirrored ? 1920 - x : x;
  return {
    x: (unmirroredX - m.offsetX) / m.scale / m.sourceWidth,
    y: (y - m.offsetY) / m.scale / m.sourceHeight,
  };
}
