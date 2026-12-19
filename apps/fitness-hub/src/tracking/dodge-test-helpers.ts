import type { CalibrationBaseline } from "./calibration.ts";
import { coverMapping } from "../stage/layout.ts";
import { makeRawPose, type BodySpec } from "./fixtures.ts";
import { rawPoseToStage } from "./transform.ts";
import { PoseIndex, type StageLandmark } from "./types.ts";

const m = coverMapping(1280, 720, true);

/** Mutable stage pose for a standing body. */
export function bodyPose(b: BodySpec): StageLandmark[] {
  return rawPoseToStage(m, makeRawPose(b))!.map((l) => ({ ...l }));
}

/** Move the whole body sideways by dx. */
export function shiftX(p: StageLandmark[], dx: number): StageLandmark[] {
  return p.map((l) => ({ ...l, x: l.x + dx }));
}

/** Lower the head and shoulders (and everything above the hips) by dy, like a crouch. */
export function lowerUpper(p: StageLandmark[], dy: number): StageLandmark[] {
  return p.map((l, i) => (i <= PoseIndex.rightWrist || i <= PoseIndex.mouthRight ? { ...l, y: l.y + dy } : { ...l }));
}

export function setVisibility(p: StageLandmark[], idx: number[], v: number): StageLandmark[] {
  const out = p.map((l) => ({ ...l }));
  for (const i of idx) out[i]!.visibility = v;
  return out;
}

export function baselineFor(b: BodySpec): CalibrationBaseline {
  return Object.freeze({
    noseY: b.noseY,
    shoulderY: b.shoulderY,
    hipY: b.hipY,
    torsoHeight: b.hipY - b.shoulderY,
    centerX: b.cx,
    ankleY: b.ankleY,
    calibratedAtMs: 0,
  });
}

export const ADULT: BodySpec = { cx: 960, noseY: 250, shoulderY: 330, hipY: 570, kneeY: 780, ankleY: 960, halfWidth: 100 };
export const TODDLER: BodySpec = { cx: 960, noseY: 560, shoulderY: 610, hipY: 720, kneeY: 820, ankleY: 905, halfWidth: 60 };
