import type { CalibrationBaseline } from "../tracking/calibration.ts";
import { BODY_HEIGHT_IN_TORSOS } from "../tracking/crouch.ts";
import { MIN_VISIBILITY, PoseIndex, midpoint, type StagePose } from "../tracking/types.ts";
import type { Difficulty } from "../hub/registry.ts";

export interface CadenceTier {
  /** Steps per second at which speed01 reaches 1. Steps below the activity floor still count proportionally. */
  fullSpeedStepsPerSec: number;
  /** Minimum amplitude of a knee (or bounce) swing that counts as a step, in torso heights. Smaller swings are jitter. */
  minSwing: number;
  /** Designer's minimum run-in-place cadence, steps per second (reported as running once reached). */
  minStepsPerSec: number;
}

export interface RunCadenceConfig {
  tiers: Record<Difficulty, CadenceTier>;
  /** Cadence is estimated over this trailing window. */
  windowMs: number;
  /** No step for this long starts the decay to zero. */
  idleAfterMs: number;
  /** EMA time constant for speed output while running. */
  smoothTauMs: number;
  /** Time constant of the decay back to zero after stopping. */
  decayTauMs: number;
  /** Pose loss up to this long holds the last speed. */
  lostGraceMs: number;
  minVisibility: number;
  /** Minimum time between counted steps (caps cadence at 1000/this Hz). */
  minStepIntervalMs: number;
}

const torso = (bodyRatio: number): number => bodyRatio * BODY_HEIGHT_IN_TORSOS;

/**
 * Bouncy Hurdles' gameplay-tunables.json has no run-in-place cadence section. The knee-lift
 * amplitudes and minimum cadences come from the Designer's pass-the-banana/gameplay-tunables.json
 * cadence_and_lunge_thresholds (knee_lift_delta_norm, run_in_place_min_steps_per_sec), converted
 * from body-height to torso-height units (* 2.9). Full-speed cadence, windows and decay are
 * engineering defaults.
 */
export const DEFAULT_RUN_CADENCE: RunCadenceConfig = {
  tiers: {
    toddler_easy: { fullSpeedStepsPerSec: 3.0, minSwing: torso(0.035), minStepsPerSec: 1.2 },
    family_standard: { fullSpeedStepsPerSec: 4.0, minSwing: torso(0.055), minStepsPerSec: 2.0 },
  },
  windowMs: 1500,
  idleAfterMs: 600,
  smoothTauMs: 150,
  decayTauMs: 450,
  lostGraceMs: 300,
  minVisibility: MIN_VISIBILITY,
  minStepIntervalMs: 120,
};

export type CadenceSource = "knees" | "bounce" | null;

export interface RunCadenceState {
  /** Smoothed running speed, 0..1. */
  speed01: number;
  /** Steps per second over the trailing window (0 when idle). */
  cadenceHz: number;
  running: boolean;
  measuredBy: CadenceSource;
  tracked: boolean;
}

/**
 * Counts steps from alternating vertical motion.
 * Knees: the difference (left knee lift - right knee lift) relative to the hips swings sign as the
 * legs alternate; each swing past +/- minSwing/2 counts one step, and the swing must reverse fully.
 * Bounce fallback (knees hidden): peaks of the hip (or shoulder) vertical position.
 */
export class RunCadenceDetector {
  readonly config: RunCadenceConfig;
  private difficulty: Difficulty;
  private steps: number[] = [];
  private lastStepMs: number | null = null;
  // knee swing state: -1 = waiting for positive extreme, 1 = waiting for negative, 0 = unset
  private swingSide = 0;
  private swingMin = Infinity;
  private swingMax = -Infinity;
  private bounceMin = Infinity;
  private bounceMax = -Infinity;
  private bounceRising = false;
  private src: CadenceSource = null;
  private speed = 0;
  private lastUpdateMs: number | null = null;
  private lastTrackedMs: number | null = null;
  private lastCadence = 0;

  constructor(difficulty: Difficulty = "family_standard", config: Partial<RunCadenceConfig> = {}) {
    this.difficulty = difficulty;
    this.config = { ...DEFAULT_RUN_CADENCE, ...config };
  }

  setDifficulty(d: Difficulty): void {
    this.difficulty = d;
  }

  reset(): void {
    this.steps = [];
    this.lastStepMs = null;
    this.resetSignals();
    this.speed = 0;
    this.lastUpdateMs = null;
    this.lastTrackedMs = null;
    this.lastCadence = 0;
  }

  private resetSignals(): void {
    this.swingSide = 0;
    this.swingMin = Infinity;
    this.swingMax = -Infinity;
    this.bounceMin = Infinity;
    this.bounceMax = -Infinity;
    this.bounceRising = false;
    this.src = null;
  }

  update(pose: StagePose | null, baseline: CalibrationBaseline | null, tMs: number): RunCadenceState {
    const cfg = this.config;
    const dtMs = this.lastUpdateMs === null ? 0 : Math.max(0, tMs - this.lastUpdateMs);
    this.lastUpdateMs = tMs;
    const m = pose && baseline && baseline.torsoHeight > 0 ? this.measure(pose, baseline) : null;
    if (!m) {
      const inGrace = this.lastTrackedMs !== null && tMs - this.lastTrackedMs <= cfg.lostGraceMs;
      if (inGrace) {
        return { speed01: this.speed, cadenceHz: this.lastCadence, running: this.isRunning(), measuredBy: this.src, tracked: true };
      }
      this.resetSignals();
      this.decay(dtMs);
      return { speed01: this.speed, cadenceHz: 0, running: false, measuredBy: null, tracked: false };
    }
    if (this.lastTrackedMs !== null && tMs - this.lastTrackedMs > cfg.lostGraceMs) this.resetSignals();
    this.lastTrackedMs = tMs;
    if (this.src !== m.src) {
      this.resetSignals();
      this.src = m.src;
    }
    const tier = cfg.tiers[this.difficulty];
    if (m.src === "knees") this.kneeStep(m.value, tier.minSwing, tMs);
    else this.bounceStep(m.value, tier.minSwing, tMs);

    this.steps = this.steps.filter((t) => tMs - t <= cfg.windowMs);
    const idle = this.lastStepMs === null || tMs - this.lastStepMs > cfg.idleAfterMs;
    let cadence = 0;
    if (this.steps.length >= 2) {
      // Interval between the first and last counted step, extended to now when the next step is overdue,
      // so the estimate does not sawtooth between steps.
      const first = this.steps[0]!;
      const lastStep = this.steps[this.steps.length - 1]!;
      const n = this.steps.length - 1;
      const meanInterval = (lastStep - first) / n;
      const span = lastStep - first + Math.max(0, tMs - lastStep - meanInterval);
      cadence = span > 0 ? (n * 1000) / span : 0;
    } else if (this.steps.length === 1 && !idle) {
      cadence = tier.minStepsPerSec * 0.5;
    }
    this.lastCadence = cadence;
    if (idle) {
      this.decay(dtMs);
    } else {
      const target = Math.min(1, cadence / tier.fullSpeedStepsPerSec);
      const a = dtMs > 0 ? 1 - Math.exp(-dtMs / cfg.smoothTauMs) : 1;
      this.speed += (target - this.speed) * a;
    }
    if (this.speed < 0.005) this.speed = 0;
    return { speed01: this.speed, cadenceHz: cadence, running: this.isRunning(), measuredBy: m.src, tracked: true };
  }

  private isRunning(): boolean {
    return this.lastCadence >= this.config.tiers[this.difficulty].minStepsPerSec;
  }

  private decay(dtMs: number): void {
    this.speed *= Math.exp(-dtMs / this.config.decayTauMs);
    if (this.speed < 0.005) this.speed = 0;
    this.lastCadence = 0;
  }

  private countStep(tMs: number): void {
    if (this.lastStepMs !== null && tMs - this.lastStepMs < this.config.minStepIntervalMs) return;
    this.steps.push(tMs);
    this.lastStepMs = tMs;
  }

  /** Swing detector on the left-right knee difference. */
  private kneeStep(v: number, minSwing: number, tMs: number): void {
    const half = minSwing / 2;
    if (this.swingSide === 0) {
      this.swingMin = Math.min(this.swingMin, v);
      this.swingMax = Math.max(this.swingMax, v);
      if (v - this.swingMin >= minSwing) this.swingSide = 1;
      else if (this.swingMax - v >= minSwing) this.swingSide = -1;
      return;
    }
    if (this.swingSide === 1) {
      // looking for the top
      this.swingMax = Math.max(this.swingMax, v);
      if (this.swingMax - v >= half && this.swingMax - this.swingMin >= minSwing) {
        this.countStep(tMs);
        this.swingSide = -1;
        this.swingMin = v;
      } else if (this.swingMax - v >= half) {
        this.swingSide = -1;
        this.swingMin = v;
      }
    } else {
      this.swingMin = Math.min(this.swingMin, v);
      if (v - this.swingMin >= half && this.swingMax - this.swingMin >= minSwing) {
        this.countStep(tMs);
        this.swingSide = 1;
        this.swingMax = v;
      } else if (v - this.swingMin >= half) {
        this.swingSide = 1;
        this.swingMax = v;
      }
    }
  }

  /** Peak detector on body vertical position (smaller y = higher). */
  private bounceStep(y: number, minSwing: number, tMs: number): void {
    // y in torso units, positive down.
    if (this.bounceMin === Infinity) {
      this.bounceMin = y;
      this.bounceMax = y;
    }
    if (!this.bounceRising) {
      // going down or flat: track lowest point
      this.bounceMax = Math.max(this.bounceMax, y);
      if (this.bounceMax - y >= minSwing / 2) {
        this.bounceRising = true;
        this.bounceMin = y;
      }
    } else {
      this.bounceMin = Math.min(this.bounceMin, y);
      if (y - this.bounceMin >= minSwing / 2) {
        if (this.bounceMax - this.bounceMin >= minSwing) this.countStep(tMs);
        this.bounceRising = false;
        this.bounceMax = y;
      }
    }
  }

  private measure(pose: StagePose, b: CalibrationBaseline): { value: number; src: CadenceSource } | null {
    if (pose.length < 33) return null;
    const v = this.config.minVisibility;
    const hips = midpoint(pose[PoseIndex.leftHip], pose[PoseIndex.rightHip]);
    const lk = pose[PoseIndex.leftKnee];
    const rk = pose[PoseIndex.rightKnee];
    if (hips && hips.visibility >= v && lk && rk && lk.visibility >= v && rk.visibility >= v) {
      // knee lift relative to hips; difference removes whole-body bounce.
      const left = hips.y - lk.y;
      const right = hips.y - rk.y;
      return { value: (left - right) / b.torsoHeight, src: "knees" };
    }
    if (hips && hips.visibility >= v) return { value: (hips.y - b.hipY) / b.torsoHeight, src: "bounce" };
    const shoulders = midpoint(pose[PoseIndex.leftShoulder], pose[PoseIndex.rightShoulder]);
    if (shoulders && shoulders.visibility >= v) return { value: (shoulders.y - b.shoulderY) / b.torsoHeight, src: "bounce" };
    return null;
  }
}
