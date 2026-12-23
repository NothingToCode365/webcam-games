import { insideRect, type Rect } from "../stage/layout.ts";
import { MIN_VISIBILITY, PoseIndex, poseMetrics, type StagePose } from "./types.ts";

/** Standing-height baseline captured after holding still. Immutable once produced. */
export interface CalibrationBaseline {
  readonly noseY: number;
  readonly shoulderY: number;
  readonly hipY: number;
  /** hipY - shoulderY, px. Scale reference for every motion primitive. */
  readonly torsoHeight: number;
  readonly centerX: number;
  /** Mean ankle y, or null when the feet were clipped or not visible during calibration. */
  readonly ankleY: number | null;
  readonly calibratedAtMs: number;
}

export interface CalibrationConfig {
  /** Standing box on the 1920x1080 stage. Nose, shoulders and hips must be inside it. */
  box: Rect;
  /** Hold-still duration. */
  durationMs: number;
  minVisibility: number;
  /**
   * Max frame-to-frame movement of nose, shoulders or hips, as a fraction of torso height.
   * Relative, so toddlers and adults get the same tolerance.
   */
  maxJitterRatio: number;
  /** Tracking may drop out for up to this long without resetting progress. */
  lostGraceMs: number;
  /** Ankles at or below this y (or with low visibility) count as clipped. */
  ankleClipY: number;
}

/** 1P calibration zone from the Designer's hub/ui-tunables.json (calibration.frame_1p.zone_px). */
export const CALIBRATION_BOX_1P: Rect = { x: 690, y: 236, w: 540, h: 744 };

export const DEFAULT_CALIBRATION: CalibrationConfig = {
  box: CALIBRATION_BOX_1P,
  durationMs: 2000,
  minVisibility: MIN_VISIBILITY,
  maxJitterRatio: 0.08,
  lostGraceMs: 300,
  ankleClipY: 1064,
};

export type CalibrationPhase = "waiting" | "holding" | "unstable" | "done";

export type CalibrationReason = "no-pose" | "core-not-visible" | "outside-box" | "moving" | null;

export interface CalibrationState {
  phase: CalibrationPhase;
  /** 0..1 */
  progress: number;
  reason: CalibrationReason;
  baseline: CalibrationBaseline | null;
}

interface Sample {
  noseY: number;
  shoulderY: number;
  hipY: number;
  centerX: number;
  ankleY: number | null;
}

interface Point {
  x: number;
  y: number;
}

interface Core {
  nose: Point;
  ls: Point;
  rs: Point;
  lh: Point;
  rh: Point;
  torsoHeight: number;
  sample: Sample;
}

type CoreRead = Core | "core-not-visible" | "outside-box" | null;

const CORE_KEYS = ["nose", "ls", "rs", "lh", "rh"] as const;

const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
};

/**
 * 2-second standing-height calibration.
 * Progress advances only while the player is inside the box, the core landmarks
 * are visible, and the body is still. Leaving the box, dropping out of tracking
 * beyond lostGraceMs, or moving resets progress to 0. The baseline uses the
 * median of the accumulated samples, so one bad frame does not skew it.
 */
export class StandingCalibrator {
  private readonly cfg: CalibrationConfig;
  private phase: CalibrationPhase = "waiting";
  private holdStartMs: number | null = null;
  private heldMs = 0;
  private lastCore: Core | null = null;
  private lostSinceMs: number | null = null;
  private samples: Sample[] = [];
  private baseline: CalibrationBaseline | null = null;
  private reason: CalibrationReason = "no-pose";

  constructor(config: Partial<CalibrationConfig> = {}) {
    this.cfg = { ...DEFAULT_CALIBRATION, ...config, box: config.box ?? DEFAULT_CALIBRATION.box };
  }

  get config(): CalibrationConfig {
    return this.cfg;
  }

  update(pose: StagePose | null, tMs: number): CalibrationState {
    if (this.phase === "done") return this.state();

    const core = pose ? this.readCore(pose) : null;

    if (core === null || typeof core === "string") {
      const reason: CalibrationReason = core ?? "no-pose";
      // Outside the box resets at once; a tracking dropout gets a short grace.
      if (reason === "outside-box") {
        this.resetProgress(reason, "waiting");
        return this.state();
      }
      if (this.lostSinceMs === null) this.lostSinceMs = tMs;
      if (tMs - this.lostSinceMs > this.cfg.lostGraceMs || this.heldMs === 0) {
        this.resetProgress(reason, "waiting");
      } else {
        this.reason = reason;
      }
      return this.state();
    }

    // Returned within grace: the gap does not count toward the hold.
    if (this.lostSinceMs !== null && this.holdStartMs !== null) {
      this.holdStartMs += tMs - this.lostSinceMs;
    }
    this.lostSinceMs = null;

    let moving = false;
    if (this.lastCore) {
      const tol = this.cfg.maxJitterRatio * Math.max(1, core.torsoHeight);
      for (const k of CORE_KEYS) {
        const a = core[k];
        const b = this.lastCore[k];
        if (Math.hypot(a.x - b.x, a.y - b.y) > tol) moving = true;
      }
    }
    this.lastCore = core;

    if (moving) {
      this.resetProgress("moving", "unstable");
      this.lastCore = core;
      return this.state();
    }

    if (this.holdStartMs === null) this.holdStartMs = tMs;
    this.heldMs = tMs - this.holdStartMs;
    this.phase = "holding";
    this.reason = null;
    this.samples.push(core.sample);

    if (this.heldMs >= this.cfg.durationMs) {
      this.baseline = this.buildBaseline(tMs);
      this.phase = "done";
    }
    return this.state();
  }

  reset(): void {
    this.phase = "waiting";
    this.holdStartMs = null;
    this.heldMs = 0;
    this.lastCore = null;
    this.lostSinceMs = null;
    this.samples = [];
    this.baseline = null;
    this.reason = "no-pose";
  }

  get current(): CalibrationState {
    return this.state();
  }

  private state(): CalibrationState {
    const progress = this.phase === "done" ? 1 : Math.min(1, this.heldMs / this.cfg.durationMs);
    return { phase: this.phase, progress, reason: this.reason, baseline: this.baseline };
  }

  private resetProgress(reason: CalibrationReason, phase: CalibrationPhase): void {
    this.holdStartMs = null;
    this.heldMs = 0;
    this.samples = [];
    this.lastCore = null;
    this.phase = phase;
    this.reason = reason;
  }

  private readCore(pose: StagePose): CoreRead {
    const m = poseMetrics(pose);
    if (!m) return null;
    const idx = [PoseIndex.nose, PoseIndex.leftShoulder, PoseIndex.rightShoulder, PoseIndex.leftHip, PoseIndex.rightHip];
    if (idx.some((i) => pose[i]!.visibility < this.cfg.minVisibility)) return "core-not-visible";
    const ls = pose[PoseIndex.leftShoulder]!;
    const rs = pose[PoseIndex.rightShoulder]!;
    const lh = pose[PoseIndex.leftHip]!;
    const rh = pose[PoseIndex.rightHip]!;
    const inside = [m.nose, ls, rs, lh, rh].every((p) => insideRect({ x: p.x, y: p.y }, this.cfg.box));
    if (!inside) return "outside-box";

    const ankles = [pose[PoseIndex.leftAnkle]!, pose[PoseIndex.rightAnkle]!].filter(
      (a) => a.visibility >= this.cfg.minVisibility && a.y < this.cfg.ankleClipY && a.y >= 0,
    );
    const ankleY = ankles.length ? ankles.reduce((s, a) => s + a.y, 0) / ankles.length : null;

    return {
      nose: m.nose,
      ls,
      rs,
      lh,
      rh,
      torsoHeight: m.torsoHeight,
      sample: { noseY: m.nose.y, shoulderY: m.shoulderMid.y, hipY: m.hipMid.y, centerX: m.centerX, ankleY },
    };
  }

  private buildBaseline(tMs: number): CalibrationBaseline {
    const s = this.samples;
    const shoulderY = median(s.map((x) => x.shoulderY));
    const hipY = median(s.map((x) => x.hipY));
    const ankles = s.map((x) => x.ankleY).filter((y): y is number => y !== null);
    // Feet count only if they were visible in most samples.
    const ankleY = ankles.length >= s.length / 2 ? median(ankles) : null;
    return Object.freeze({
      noseY: median(s.map((x) => x.noseY)),
      shoulderY,
      hipY,
      torsoHeight: hipY - shoulderY,
      centerX: median(s.map((x) => x.centerX)),
      ankleY,
      calibratedAtMs: tMs,
    });
  }
}
