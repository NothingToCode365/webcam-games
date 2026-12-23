import { POSE_LANDMARK_COUNT, PoseIndex, type Landmark, type MultiPoseDetector, type RawMultiPose } from "./types.ts";

/**
 * Deterministic pose fixtures for ?pose=fixture and tests.
 * Poses are RAW (unmirrored) camera-image landmarks, exactly like MediaPipe output,
 * so they go through the same mirroring as live input.
 */

function blankPose(): Landmark[] {
  return Array.from({ length: POSE_LANDMARK_COUNT }, () => ({ x: 0.5, y: 0.6, z: 0, visibility: 0.1 }));
}

export interface FixturePerson {
  /** Raw (unmirrored) torso centre x, 0-1. */
  centreX: number;
  /** Shoulder height, 0-1. */
  shoulderY?: number;
}

/**
 * A person whose hands swipe. phase offsets the motion.
 * Hands move in a horizontal sweep around the torso; speed is set so the
 * stage-space hand speed peaks well above the arcade threshold.
 */
export function fixturePerson(tMs: number, person: FixturePerson, phase = 0): Landmark[] {
  const pose = blankPose();
  const sy = person.shoulderY ?? 0.42;
  const cx = person.centreX;
  const set = (i: number, x: number, y: number, v = 0.95): void => {
    pose[i] = { x, y, z: 0, visibility: v };
  };
  set(PoseIndex.nose, cx, sy - 0.15);
  // Raw image: person's left is on image right.
  set(PoseIndex.leftShoulder, cx + 0.06, sy);
  set(PoseIndex.rightShoulder, cx - 0.06, sy);
  set(PoseIndex.leftHip, cx + 0.05, sy + 0.25);
  set(PoseIndex.rightHip, cx - 0.05, sy + 0.25);

  const w = (2 * Math.PI) / 1400; // 1.4 s per sweep cycle
  const s = Math.sin(w * tMs + phase);
  const c = Math.cos(w * tMs + phase);
  // left hand: sweeps horizontally, amplitude 0.12 of frame width
  const lx = cx + 0.14 + 0.12 * s;
  const ly = sy + 0.05 + 0.06 * c;
  set(PoseIndex.leftElbow, cx + 0.1 + 0.06 * s, sy + 0.12);
  set(PoseIndex.leftWrist, lx, ly);
  set(PoseIndex.leftIndex, lx + 0.01, ly - 0.03);
  // right hand: opposite phase, vertical sweep
  const rx = cx - 0.14 - 0.05 * c;
  const ry = sy + 0.05 + 0.12 * s;
  set(PoseIndex.rightElbow, cx - 0.1, sy + 0.12 + 0.05 * s);
  set(PoseIndex.rightWrist, rx, ry);
  set(PoseIndex.rightIndex, rx - 0.01, ry - 0.03);
  return pose;
}

export interface FixtureOptions {
  players?: 1 | 2;
  /** Swap the order poses are returned in, to exercise slot stability. */
  reverseOrder?: boolean;
  /** Hide player 1 during [fromMs, toMs) to exercise leaving/re-entering. */
  hidePlayer1?: [number, number];
}

export function fixturePosesAt(tMs: number, opts: FixtureOptions = {}): Landmark[][] {
  const players = opts.players ?? 2;
  const p0 = fixturePerson(tMs, { centreX: players === 2 ? 0.68 : 0.5 }, 0);
  if (players === 1) return [p0];
  const hidden = opts.hidePlayer1 && tMs >= opts.hidePlayer1[0] && tMs < opts.hidePlayer1[1];
  const p1 = fixturePerson(tMs, { centreX: 0.32 }, Math.PI / 2);
  const list = hidden ? [p0] : [p0, p1];
  return opts.reverseOrder ? [...list].reverse() : list;
}

export class FixtureMultiPoseDetector implements MultiPoseDetector {
  private readonly opts: FixtureOptions;
  constructor(opts: FixtureOptions = {}) {
    this.opts = opts;
  }
  detect(timestampMs: number): RawMultiPose {
    return { poses: fixturePosesAt(timestampMs, this.opts) };
  }
}
