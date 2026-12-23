import type { CalibrationBaseline } from "./calibration.ts";
import { MIN_VISIBILITY, PoseIndex, type StagePose } from "./types.ts";

export type LaneCount = 2 | 3;
export type LaneIndex = 0 | 1 | 2;

export interface LaneConfig {
  laneCount: LaneCount;
  /**
   * Width of one lane in stage px. Defaults to the Designer's Jungle Dodge
   * lane width at the Action Line (405 px).
   */
  laneWidthPx: number;
  /** Must cross a boundary by this fraction of a lane width to change lane (Designer: 0.12). */
  boundaryMarginFraction: number;
  /** ...and stay there this long (Designer: 120 ms). */
  holdMs: number;
  /** Minimum visibility for the hip (or shoulder) landmarks used as the source. */
  minVisibility: number;
  /** Keep the last lane and report tracked: true for this long after tracking is lost. */
  lostGraceMs: number;
}

/** From jungle-dodge/gameplay-tunables.json: track + player_tracking.lane_change_hysteresis. */
export const DEFAULT_LANES: LaneConfig = {
  laneCount: 3,
  laneWidthPx: 405,
  boundaryMarginFraction: 0.12,
  holdMs: 120,
  minVisibility: MIN_VISIBILITY,
  lostGraceMs: 300,
};

/** Toddler assist lane margin (Designer: toddler_assist.lane_margin_fraction 0.08). */
export const TODDLER_LANE_MARGIN = 0.08;

export interface LaneState {
  lane: LaneIndex;
  /** Lateral offset from the lane centre reference, in lane widths. 0 = centre; +1 = one lane to the right. */
  normalizedX: number;
  tracked: boolean;
  /** Which landmarks supplied x this frame. */
  source: "hips" | "shoulders" | null;
}

export interface LateralSample {
  x: number;
  source: "hips" | "shoulders";
}

/** Hip midpoint x, falling back to shoulder midpoint x (torso centre) when hips are not visible. */
export function lateralSample(pose: StagePose | null, minVisibility = MIN_VISIBILITY): LateralSample | null {
  if (!pose || pose.length < 33) return null;
  const lh = pose[PoseIndex.leftHip]!;
  const rh = pose[PoseIndex.rightHip]!;
  if (lh.visibility >= minVisibility && rh.visibility >= minVisibility) return { x: (lh.x + rh.x) / 2, source: "hips" };
  const ls = pose[PoseIndex.leftShoulder]!;
  const rs = pose[PoseIndex.rightShoulder]!;
  if (ls.visibility >= minVisibility && rs.visibility >= minVisibility) return { x: (ls.x + rs.x) / 2, source: "shoulders" };
  return null;
}

/** Lane boundaries as offsets (lane widths) from the centre reference. */
export function laneBoundaries(laneCount: LaneCount): number[] {
  return laneCount === 3 ? [-0.5, 0.5] : [0];
}

/** Lane containing offset u with no hysteresis. */
export function laneAt(u: number, laneCount: LaneCount): LaneIndex {
  if (laneCount === 2) return u < 0 ? 0 : 1;
  if (u < -0.5) return 0;
  if (u < 0.5) return 1;
  return 2;
}

/**
 * Lateral lane detector with spatial hysteresis and a dwell time.
 * To leave the current lane, the source x must cross the boundary by
 * boundaryMarginFraction of a lane width and remain there for holdMs.
 * A jump across two lanes (3-lane mode) is allowed when the far boundary is crossed the same way.
 */
export class LaneDetector {
  readonly config: LaneConfig;
  private lane: LaneIndex;
  private pendingLane: LaneIndex | null = null;
  private pendingSinceMs = 0;
  private lastTrackedMs: number | null = null;
  private lastNormalizedX = 0;
  private centerX: number;

  constructor(config: Partial<LaneConfig> = {}, centerX = 960) {
    this.config = { ...DEFAULT_LANES, ...config };
    this.centerX = centerX;
    this.lane = this.centreLane();
  }

  private centreLane(): LaneIndex {
    return this.config.laneCount === 3 ? 1 : 0;
  }

  get currentLane(): LaneIndex {
    return this.lane;
  }

  /** Set the centre reference (CalibrationBaseline.centerX). */
  setCenter(centerX: number): void {
    this.centerX = centerX;
  }

  reset(centerX?: number): void {
    if (centerX !== undefined) this.centerX = centerX;
    this.lane = this.centreLane();
    this.pendingLane = null;
    this.lastTrackedMs = null;
    this.lastNormalizedX = 0;
  }

  update(pose: StagePose | null, baseline: CalibrationBaseline | null, tMs: number): LaneState {
    const cfg = this.config;
    if (baseline) this.centerX = baseline.centerX;
    const sample = lateralSample(pose, cfg.minVisibility);

    if (!sample) {
      this.pendingLane = null;
      const inGrace = this.lastTrackedMs !== null && tMs - this.lastTrackedMs <= cfg.lostGraceMs;
      return { lane: this.lane, normalizedX: this.lastNormalizedX, tracked: inGrace, source: null };
    }
    this.lastTrackedMs = tMs;
    const u = (sample.x - this.centerX) / cfg.laneWidthPx;
    this.lastNormalizedX = u;

    const target = this.targetLane(u);
    if (target === this.lane) {
      this.pendingLane = null;
    } else if (this.pendingLane !== target) {
      this.pendingLane = target;
      this.pendingSinceMs = tMs;
      if (cfg.holdMs <= 0) this.commit(target);
    } else if (tMs - this.pendingSinceMs >= cfg.holdMs) {
      this.commit(target);
    }
    return { lane: this.lane, normalizedX: u, tracked: true, source: sample.source };
  }

  private commit(target: LaneIndex): void {
    this.lane = target;
    this.pendingLane = null;
  }

  /**
   * Candidate lane given the current lane and margin. Moving right requires crossing
   * the right boundary + margin; moving left requires crossing the left boundary - margin.
   */
  private targetLane(u: number): LaneIndex {
    const m = this.config.boundaryMarginFraction;
    if (this.config.laneCount === 2) {
      if (this.lane === 0) return u > 0 + m ? 1 : 0;
      return u < 0 - m ? 0 : 1;
    }
    const b = laneBoundaries(3);
    const left = b[0]!;
    const right = b[1]!;
    switch (this.lane) {
      case 1:
        if (u < left - m) return 0;
        if (u > right + m) return 2;
        return 1;
      case 0:
        if (u > right + m) return 2;
        if (u > left + m) return 1;
        return 0;
      case 2:
        if (u < left - m) return 0;
        if (u < right - m) return 1;
        return 2;
      default:
        return laneAt(u, 3);
    }
  }
}
