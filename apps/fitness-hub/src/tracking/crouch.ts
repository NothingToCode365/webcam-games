import type { CalibrationBaseline } from "./calibration.ts";
import { MIN_VISIBILITY, PoseIndex, midpoint, type StagePose } from "./types.ts";

export interface CrouchConfig {
  /** Enter crouch when the drop reaches this fraction of torsoHeight. */
  enterDropRatio: number;
  /** Leave crouch when the drop falls below this fraction of torsoHeight. */
  exitDropRatio: number;
  /** Crouch state changes only after the new state holds this long (Designer: 100 ms). */
  minHoldMs: number;
  /** Weight of the nose drop vs the shoulder drop in the combined measure (Designer crouch_source: head). */
  noseWeight: number;
  minVisibility: number;
  /** Keep the last crouch state and report tracked: true for this long after tracking is lost. */
  lostGraceMs: number;
}

/**
 * Defaults derived from jungle-dodge/gameplay-tunables.json player_tracking.crouch:
 * enter ratio 0.78 -> head dropped 22% of standing body height; exit 0.85 -> 15%.
 * Calibration does not store body height (feet may be clipped), so the drop is scaled by
 * torsoHeight. A standing body (nose to ankle) is about 2.9 torso heights, so
 * 0.22 * 2.9 = 0.64 and 0.15 * 2.9 = 0.44. These are starting values to tune on the TV.
 */
export const BODY_HEIGHT_IN_TORSOS = 2.9;

export const DEFAULT_CROUCH: CrouchConfig = {
  enterDropRatio: 0.64,
  exitDropRatio: 0.44,
  minHoldMs: 100,
  noseWeight: 0.7,
  minVisibility: MIN_VISIBILITY,
  lostGraceMs: 300,
};

/** Toddler assist: Designer crouch_enter_ratio 0.85 -> 15% of body height -> ~0.44 torso. Exit kept below it. */
export const TODDLER_CROUCH: Partial<CrouchConfig> = { enterDropRatio: 0.44, exitDropRatio: 0.3 };

export interface CrouchState {
  crouching: boolean;
  /** Downward drop from the standing baseline, in torso heights. 0 = standing, positive = lower. */
  crouchRatio: number;
  tracked: boolean;
}

/** Convert a Designer body-height ratio (e.g. 0.78) to a torso-relative drop. */
export function bodyRatioToTorsoDrop(ratio: number): number {
  return (1 - ratio) * BODY_HEIGHT_IN_TORSOS;
}

export class CrouchDetector {
  readonly config: CrouchConfig;
  private crouching = false;
  private pendingSinceMs: number | null = null;
  private lastTrackedMs: number | null = null;
  private lastRatio = 0;

  constructor(config: Partial<CrouchConfig> = {}) {
    this.config = { ...DEFAULT_CROUCH, ...config };
  }

  get isCrouching(): boolean {
    return this.crouching;
  }

  reset(): void {
    this.crouching = false;
    this.pendingSinceMs = null;
    this.lastTrackedMs = null;
    this.lastRatio = 0;
  }

  /**
   * Drop measure in torso heights, from the calibrated standing nose and shoulder heights.
   * Without a baseline there is no standing reference, so the result is untracked.
   */
  update(pose: StagePose | null, baseline: CalibrationBaseline | null, tMs: number): CrouchState {
    const cfg = this.config;
    const drop = pose && baseline ? this.measureDrop(pose, baseline) : null;
    if (drop === null) {
      this.pendingSinceMs = null;
      const inGrace = this.lastTrackedMs !== null && tMs - this.lastTrackedMs <= cfg.lostGraceMs;
      return { crouching: this.crouching, crouchRatio: this.lastRatio, tracked: inGrace };
    }
    this.lastTrackedMs = tMs;
    this.lastRatio = drop;

    const wants = this.crouching ? drop >= cfg.exitDropRatio : drop >= cfg.enterDropRatio;
    if (wants === this.crouching) {
      this.pendingSinceMs = null;
    } else if (this.pendingSinceMs === null) {
      this.pendingSinceMs = tMs;
      if (cfg.minHoldMs <= 0) this.crouching = wants;
    } else if (tMs - this.pendingSinceMs >= cfg.minHoldMs) {
      this.crouching = wants;
      this.pendingSinceMs = null;
    }
    return { crouching: this.crouching, crouchRatio: drop, tracked: true };
  }

  private measureDrop(pose: StagePose, baseline: CalibrationBaseline): number | null {
    if (pose.length < 33 || baseline.torsoHeight <= 0) return null;
    const v = this.config.minVisibility;
    const nose = pose[PoseIndex.nose]!;
    const shoulders = midpoint(pose[PoseIndex.leftShoulder], pose[PoseIndex.rightShoulder]);
    const noseOk = nose.visibility >= v;
    const shouldersOk = !!shoulders && shoulders.visibility >= v;
    if (!noseOk && !shouldersOk) return null;
    const noseDrop = (nose.y - baseline.noseY) / baseline.torsoHeight;
    const shoulderDrop = shoulders ? (shoulders.y - baseline.shoulderY) / baseline.torsoHeight : noseDrop;
    if (noseOk && shouldersOk) return this.config.noseWeight * noseDrop + (1 - this.config.noseWeight) * shoulderDrop;
    return noseOk ? noseDrop : shoulderDrop;
  }
}
