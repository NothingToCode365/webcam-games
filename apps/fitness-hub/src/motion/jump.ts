import type { CalibrationBaseline } from "../tracking/calibration.ts";
import { BODY_HEIGHT_IN_TORSOS } from "../tracking/crouch.ts";
import { MIN_VISIBILITY, PoseIndex, midpoint, type StagePose } from "../tracking/types.ts";
import type { Difficulty } from "../hub/registry.ts";

export type { Difficulty };

export interface JumpTier {
  /** Minimum upward hip (or shoulder) lift, in torso heights. */
  minHipLift: number;
  /** Minimum upward lift of both ankles, in torso heights. Optional assist only. */
  minAnkleLift: number;
  /** Minimum upward hip velocity, in torso heights per second. */
  minUpwardVelocity: number;
  /** The lift/velocity condition must hold this long before a jump fires (rejects single-frame spikes). */
  holdAirtimeMs: number;
}

export interface JumpConfig {
  tiers: Record<Difficulty, JumpTier>;
  /** No second jump can fire within this time of the previous one. */
  cooldownMs: number;
  /** Landing: airborne ends when lift falls below this fraction of the tier's hip lift threshold. */
  landingFraction: number;
  /** A velocity-triggered jump also needs at least this fraction of the hip lift threshold, so jitter spikes do not fire. */
  velocityLiftFraction: number;
  minVisibility: number;
  /** Pose loss up to this long keeps the current airborne state and never fires. */
  lostGraceMs: number;
  /** After a dropout longer than the grace, the velocity history is discarded. */
  velocityWindowMs: number;
}

const torso = (bodyRatio: number): number => bodyRatio * BODY_HEIGHT_IN_TORSOS;

/**
 * From bouncy-hurdles/gameplay-tunables.json jump_detection. Designer ratios are fractions of
 * standing body height (H_stand); calibration stores torsoHeight, and a standing body is about
 * 2.9 torso heights (same conversion as CrouchDetector), so each ratio is multiplied by 2.9.
 * toddler_easy uses the Designer's "toddler_low" tier.
 */
export const DEFAULT_JUMP: JumpConfig = {
  tiers: {
    toddler_easy: {
      minHipLift: torso(0.038),
      minAnkleLift: torso(0.025),
      minUpwardVelocity: torso(0.28),
      holdAirtimeMs: 80,
    },
    family_standard: {
      minHipLift: torso(0.065),
      minAnkleLift: torso(0.045),
      minUpwardVelocity: torso(0.42),
      holdAirtimeMs: 110,
    },
  },
  cooldownMs: 320,
  landingFraction: 0.5,
  velocityLiftFraction: 0.5,
  minVisibility: MIN_VISIBILITY,
  lostGraceMs: 300,
  velocityWindowMs: 120,
};

export type JumpSource = "hips" | "shoulders" | null;

export interface JumpState {
  /** True only on the frame a jump is detected. */
  justJumped: boolean;
  airborne: boolean;
  /** Upward displacement from the standing baseline, in torso heights (negative = below baseline). */
  liftNormalized: number;
  /** Upward velocity, torso heights per second. */
  upwardVelocity: number;
  /** Which landmark measured the lift this frame. */
  measuredBy: JumpSource;
  tracked: boolean;
}

interface Sample {
  t: number;
  y: number;
  src: JumpSource;
}

export class JumpDetector {
  readonly config: JumpConfig;
  private difficulty: Difficulty;
  private airborne = false;
  private firedAtMs: number | null = null;
  private candidateSinceMs: number | null = null;
  private history: Sample[] = [];
  private lastTrackedMs: number | null = null;
  private lastLift = 0;

  constructor(difficulty: Difficulty = "family_standard", config: Partial<JumpConfig> = {}) {
    this.difficulty = difficulty;
    this.config = { ...DEFAULT_JUMP, ...config };
  }

  get tier(): JumpTier {
    return this.config.tiers[this.difficulty];
  }

  setDifficulty(d: Difficulty): void {
    this.difficulty = d;
  }

  reset(): void {
    this.airborne = false;
    this.firedAtMs = null;
    this.candidateSinceMs = null;
    this.history = [];
    this.lastTrackedMs = null;
    this.lastLift = 0;
  }

  update(pose: StagePose | null, baseline: CalibrationBaseline | null, tMs: number): JumpState {
    const cfg = this.config;
    const m = pose && baseline && baseline.torsoHeight > 0 ? this.measure(pose, baseline) : null;
    if (!m) {
      this.candidateSinceMs = null;
      const inGrace = this.lastTrackedMs !== null && tMs - this.lastTrackedMs <= cfg.lostGraceMs;
      if (!inGrace) this.history = [];
      return {
        justJumped: false,
        airborne: this.airborne,
        liftNormalized: this.lastLift,
        upwardVelocity: 0,
        measuredBy: null,
        tracked: inGrace,
      };
    }
    // After a long dropout, do not compute velocity across the gap.
    if (this.lastTrackedMs !== null && tMs - this.lastTrackedMs > cfg.lostGraceMs) this.history = [];
    // Source switch (hips <-> shoulders) changes the reference; restart velocity history.
    if (this.history.length && this.history[this.history.length - 1]!.src !== m.src) this.history = [];
    this.lastTrackedMs = tMs;

    this.history.push({ t: tMs, y: m.y, src: m.src });
    while (this.history.length > 2 && tMs - this.history[1]!.t >= cfg.velocityWindowMs / 2) this.history.shift();
    const first = this.history[0]!;
    const dt = (tMs - first.t) / 1000;
    const vel = dt > 0 ? (first.y - m.y) / baseline!.torsoHeight / dt : 0;
    this.lastLift = m.lift;

    const tier = this.tier;
    const liftHit = m.lift >= tier.minHipLift;
    const ankleHit = m.ankleLift !== null && m.ankleLift >= tier.minAnkleLift;
    const velHit = vel >= tier.minUpwardVelocity && m.lift >= tier.minHipLift * cfg.velocityLiftFraction;
    const wants = liftHit || ankleHit || velHit;

    let justJumped = false;
    if (this.airborne) {
      if (m.lift < tier.minHipLift * cfg.landingFraction && (m.ankleLift === null || m.ankleLift < tier.minAnkleLift * cfg.landingFraction)) {
        this.airborne = false;
      }
      this.candidateSinceMs = null;
    } else {
      const cooled = this.firedAtMs === null || tMs - this.firedAtMs >= cfg.cooldownMs;
      if (wants && cooled) {
        if (this.candidateSinceMs === null) this.candidateSinceMs = tMs;
        if (tMs - this.candidateSinceMs >= tier.holdAirtimeMs) {
          justJumped = true;
          this.airborne = true;
          this.firedAtMs = tMs;
          this.candidateSinceMs = null;
        }
      } else {
        this.candidateSinceMs = null;
      }
    }
    return { justJumped, airborne: this.airborne, liftNormalized: m.lift, upwardVelocity: vel, measuredBy: m.src, tracked: true };
  }

  private measure(pose: StagePose, b: CalibrationBaseline): { y: number; lift: number; ankleLift: number | null; src: JumpSource } | null {
    if (pose.length < 33) return null;
    const v = this.config.minVisibility;
    const hips = midpoint(pose[PoseIndex.leftHip], pose[PoseIndex.rightHip]);
    const shoulders = midpoint(pose[PoseIndex.leftShoulder], pose[PoseIndex.rightShoulder]);
    let y: number;
    let lift: number;
    let src: JumpSource;
    if (hips && hips.visibility >= v) {
      y = hips.y;
      lift = (b.hipY - hips.y) / b.torsoHeight;
      src = "hips";
    } else if (shoulders && shoulders.visibility >= v) {
      y = shoulders.y;
      lift = (b.shoulderY - shoulders.y) / b.torsoHeight;
      src = "shoulders";
    } else {
      return null;
    }
    let ankleLift: number | null = null;
    if (b.ankleY !== null) {
      const la = pose[PoseIndex.leftAnkle];
      const ra = pose[PoseIndex.rightAnkle];
      if (la && ra && la.visibility >= v && ra.visibility >= v) ankleLift = (b.ankleY - (la.y + ra.y) / 2) / b.torsoHeight;
    }
    return { y, lift, ankleLift, src };
  }
}
