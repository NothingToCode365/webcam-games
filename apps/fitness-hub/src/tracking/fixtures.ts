import { coverMapping } from "../stage/layout.ts";
import type { PoseDetector, RawLandmark, RawPose, RawPoseFrame } from "./types.ts";
import { PoseIndex } from "./types.ts";
import { stageToNormalized } from "./transform.ts";

/** Fixture camera frame: 16:9, so stage mapping is a straight 1.5x scale plus mirror. */
export const FIXTURE_FRAME = { width: 1280, height: 720 };

export interface BodySpec {
  /** Stage x of the body centre. */
  cx: number;
  noseY: number;
  shoulderY: number;
  hipY: number;
  kneeY: number;
  ankleY: number;
  /** Half shoulder width, px. */
  halfWidth: number;
  /** Visibility of ankles, heels and feet (low = clipped / not visible). */
  feetVisibility?: number;
  visibility?: number;
  /** Seated: knees pushed forward toward the camera, close to hip height. */
  seated?: boolean;
}

/** Build a full 33-landmark raw pose from stage-space body measurements. */
export function makeRawPose(spec: BodySpec): RawPose {
  const m = coverMapping(FIXTURE_FRAME.width, FIXTURE_FRAME.height, true);
  const vis = spec.visibility ?? 0.98;
  const feetVis = spec.feetVisibility ?? vis;
  const pts: { x: number; y: number; v: number }[] = Array.from({ length: 33 }, () => ({ x: spec.cx, y: spec.noseY, v: vis }));
  const set = (i: number, x: number, y: number, v = vis): void => {
    pts[i] = { x, y, v };
  };
  const hw = spec.halfWidth;
  const headR = Math.max(8, (spec.shoulderY - spec.noseY) * 0.6);
  const P = PoseIndex;
  // Person's left appears on the right of the mirrored stage.
  set(P.nose, spec.cx, spec.noseY);
  set(P.leftEyeInner, spec.cx + headR * 0.2, spec.noseY - headR * 0.3);
  set(P.leftEye, spec.cx + headR * 0.35, spec.noseY - headR * 0.3);
  set(P.leftEyeOuter, spec.cx + headR * 0.5, spec.noseY - headR * 0.3);
  set(P.rightEyeInner, spec.cx - headR * 0.2, spec.noseY - headR * 0.3);
  set(P.rightEye, spec.cx - headR * 0.35, spec.noseY - headR * 0.3);
  set(P.rightEyeOuter, spec.cx - headR * 0.5, spec.noseY - headR * 0.3);
  set(P.leftEar, spec.cx + headR * 0.8, spec.noseY - headR * 0.1);
  set(P.rightEar, spec.cx - headR * 0.8, spec.noseY - headR * 0.1);
  set(P.mouthLeft, spec.cx + headR * 0.3, spec.noseY + headR * 0.4);
  set(P.mouthRight, spec.cx - headR * 0.3, spec.noseY + headR * 0.4);

  set(P.leftShoulder, spec.cx + hw, spec.shoulderY);
  set(P.rightShoulder, spec.cx - hw, spec.shoulderY);
  const elbowY = (spec.shoulderY + spec.hipY) / 2;
  set(P.leftElbow, spec.cx + hw * 1.25, elbowY);
  set(P.rightElbow, spec.cx - hw * 1.25, elbowY);
  set(P.leftWrist, spec.cx + hw * 1.35, spec.hipY - 5);
  set(P.rightWrist, spec.cx - hw * 1.35, spec.hipY - 5);
  for (const [i, s] of [[P.leftPinky, 1], [P.leftIndex, 1], [P.leftThumb, 1], [P.rightPinky, -1], [P.rightIndex, -1], [P.rightThumb, -1]] as const) {
    set(i, spec.cx + s * hw * 1.38, spec.hipY + 15);
  }
  set(P.leftHip, spec.cx + hw * 0.6, spec.hipY);
  set(P.rightHip, spec.cx - hw * 0.6, spec.hipY);
  const kneeSpread = spec.seated ? 0.9 : 0.6;
  set(P.leftKnee, spec.cx + hw * kneeSpread, spec.kneeY);
  set(P.rightKnee, spec.cx - hw * kneeSpread, spec.kneeY);
  set(P.leftAnkle, spec.cx + hw * 0.6, spec.ankleY, feetVis);
  set(P.rightAnkle, spec.cx - hw * 0.6, spec.ankleY, feetVis);
  set(P.leftHeel, spec.cx + hw * 0.6, spec.ankleY + 8, feetVis);
  set(P.rightHeel, spec.cx - hw * 0.6, spec.ankleY + 8, feetVis);
  set(P.leftFootIndex, spec.cx + hw * 0.7, spec.ankleY + 18, feetVis);
  set(P.rightFootIndex, spec.cx - hw * 0.7, spec.ankleY + 18, feetVis);

  return pts.map((p): RawLandmark => {
    const n = stageToNormalized(m, p.x, p.y);
    return { x: n.x, y: n.y, z: 0, visibility: p.v };
  });
}

/** Standing adult, tall torso, feet visible. */
export const ADULT_STANDING: BodySpec = { cx: 960, noseY: 330, shoulderY: 410, hipY: 610, kneeY: 790, ankleY: 960, halfWidth: 95 };

/** Standing toddler in the calibration box: shorter torso, lower in frame, feet visible. */
export const TODDLER_STANDING: BodySpec = { cx: 960, noseY: 560, shoulderY: 610, hipY: 720, kneeY: 820, ankleY: 905, halfWidth: 60 };

/** Toddler standing close to the TV: feet clipped at the bottom of the frame. */
export const TODDLER_FEET_CLIPPED: BodySpec = { ...TODDLER_STANDING, noseY: 640, shoulderY: 700, hipY: 830, kneeY: 960, ankleY: 1075, feetVisibility: 0.1 };

/** Parent seated on the couch behind, off to the left: smaller, thighs toward camera. */
export const COUCH_PARENT: BodySpec = { cx: 420, noseY: 330, shoulderY: 380, hipY: 480, kneeY: 500, ankleY: 640, halfWidth: 55, seated: true };

export type FixtureScenario = "couch-toddler" | "adult" | "toddler-clipped" | "empty";

export const FIXTURE_SCENARIOS: readonly FixtureScenario[] = ["couch-toddler", "adult", "toddler-clipped", "empty"];

const shift = (b: BodySpec, dx: number, dy = 0): BodySpec => ({ ...b, cx: b.cx + dx, noseY: b.noseY + dy, shoulderY: b.shoulderY + dy, hipY: b.hipY + dy, kneeY: b.kneeY + dy, ankleY: b.ankleY + dy });

/**
 * Deterministic poses at time t (ms since fixture start), as raw normalized poses.
 *
 * couch-toddler loop (12 s):
 *   0.0-1.0 s  couch parent only (active play zone empty -> no player)
 *   1.0-8.0 s  couch parent + toddler standing still in the box (calibrates at ~3 s)
 *   4.0-4.033 s passer-by spike: handled by the parent shifting? no; see below
 *   8.0-10.0 s toddler steps out of the box to the left, parent stays
 *   10.0-12.0 s toddler back in the box
 * A one-frame jump of the parent's position is injected at 5 s to prove stickiness.
 */
export function fixturePoses(scenario: FixtureScenario, tMs: number): RawPose[] {
  const t = ((tMs % 12000) + 12000) % 12000;
  const jitter = (amp: number, phase: number): number => amp * Math.sin(tMs / 90 + phase);
  switch (scenario) {
    case "empty":
      return [];
    case "adult":
      return [makeRawPose(shift(ADULT_STANDING, jitter(1.5, 0), jitter(1, 1)))];
    case "toddler-clipped":
      return [makeRawPose(shift(TODDLER_FEET_CLIPPED, jitter(1.2, 0)))];
    case "couch-toddler": {
      const parentShift = Math.floor(tMs / 33) % 150 === 75 ? 40 : 0; // one-frame spike
      const parent = makeRawPose(shift(COUCH_PARENT, jitter(1, 2) + parentShift));
      if (t < 1000) return [parent];
      let dx = 0;
      if (t >= 8000 && t < 10000) dx = -420; // steps out of the calibration box
      const toddler = makeRawPose(shift(TODDLER_STANDING, dx + jitter(1.2, 0), jitter(0.8, 1)));
      return [parent, toddler];
    }
  }
}

/** ?pose=fixture2p: two standing players, P1 on the left half (tall) and P2 on the right half (toddler), plus a seated couch bystander in the background. */
export const TWO_PLAYER_LEFT: BodySpec = { ...ADULT_STANDING, cx: 650 };
export const TWO_PLAYER_RIGHT: BodySpec = { ...TODDLER_STANDING, cx: 1270 };

export function fixture2pPoses(tMs: number): RawPose[] {
  const jitter = (amp: number, phase: number): number => amp * Math.sin(tMs / 90 + phase);
  const t = ((tMs % 16000) + 16000) % 16000;
  const out: RawPose[] = [makeRawPose(shift({ ...COUCH_PARENT, cx: 960 }, jitter(1, 2)))];
  out.push(makeRawPose(shift(TWO_PLAYER_LEFT, jitter(1.5, 0), jitter(1, 1))));
  // P2 steps out briefly between 12 s and 12.4 s to exercise per-slot dropout grace.
  if (!(t >= 12000 && t < 12400)) out.push(makeRawPose(shift(TWO_PLAYER_RIGHT, jitter(1.2, 0), jitter(0.8, 1))));
  return out;
}

export class Fixture2pPoseDetector implements PoseDetector {
  private startMs: number | null = null;

  detect(timestampMs: number): RawPoseFrame {
    if (this.startMs === null) this.startMs = timestampMs;
    return { timestampMs, poses: fixture2pPoses(timestampMs - this.startMs) };
  }
}

/** PoseDetector that plays a fixture scenario from its first detect() call. */
export class FixturePoseDetector implements PoseDetector {
  private startMs: number | null = null;
  readonly scenario: FixtureScenario;

  constructor(scenario: FixtureScenario = "couch-toddler") {
    this.scenario = scenario;
  }

  detect(timestampMs: number): RawPoseFrame {
    if (this.startMs === null) this.startMs = timestampMs;
    return { timestampMs, poses: fixturePoses(this.scenario, timestampMs - this.startMs) };
  }
}
