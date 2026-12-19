import type { CalibrationBaseline } from "../tracking/calibration.ts";
import { MIN_VISIBILITY, PoseIndex, type StageLandmark, type StagePose } from "../tracking/types.ts";
import type { Difficulty } from "../hub/registry.ts";

export type { Difficulty };

export type KickFoot = "left" | "right";
/** Which landmark produced the kick: ankles first, then knees, then wrists (toddler stomp / swat). */
export type KickLimb = "ankle" | "knee" | "wrist";

export interface KickTier {
  /** Minimum limb speed, torso heights per second (Designer's min_kick_speed_px_s / referenceTorsoPx). */
  minSpeed: number;
  /** Designer's aim-assist values, passed through for KB-1 (not applied by the detector). */
  aimAssistConeDeg: number;
  aimAssistStrength: number;
}

export interface KickConfig {
  tiers: Record<Difficulty, KickTier>;
  /**
   * Engineering default: Designer's min_kick_speed_px_s are stage pixels per second with no
   * stated body scale. They are converted to torso heights per second using the project's
   * standard standing torso (200 px, the fallback baseline used by every game module).
   */
  referenceTorsoPx: number;
  /** Velocity is measured over this look-back window. */
  velocityWindowMs: number;
  /** Minimum net displacement over the window, in torso heights, so jitter spikes cannot fire. */
  minDisplacement: number;
  /** Speed for a kick at full power, as a multiple of the tier's minSpeed. */
  fullPowerSpeedMult: number;
  /** After a kick, no other kick fires for this long. */
  refractoryMs: number;
  /** After the refractory, the next kick needs every limb slower than this fraction of minSpeed (re-arm). */
  rearmSpeedFraction: number;
  /** |horizontal swing| / swing length below this counts as a centre (forward) kick: aimDir 0. */
  centerDeadzone: number;
  /** Knee / wrist swings are scaled by this before comparing with the ankle threshold (they travel less). */
  fallbackSpeedGain: Record<KickLimb, number>;
  minVisibility: number;
  /** Pose loss up to this long keeps state; longer discards velocity history. */
  lostGraceMs: number;
}

export const DEFAULT_KICK: KickConfig = {
  tiers: {
    toddler_easy: { minSpeed: 210 / 200, aimAssistConeDeg: 38, aimAssistStrength: 0.78 },
    family_standard: { minSpeed: 320 / 200, aimAssistConeDeg: 24, aimAssistStrength: 0.52 },
  },
  referenceTorsoPx: 200,
  velocityWindowMs: 120,
  minDisplacement: 0.08,
  fullPowerSpeedMult: 3,
  refractoryMs: 350,
  rearmSpeedFraction: 0.5,
  centerDeadzone: 0.35,
  fallbackSpeedGain: { ankle: 1, knee: 1.6, wrist: 1 },
  minVisibility: MIN_VISIBILITY,
  lostGraceMs: 300,
};

export interface KickState {
  /** True only on the frame a kick is detected. */
  justKicked: boolean;
  foot: KickFoot | null;
  /** -1 = screen left .. 0 = centre .. +1 = screen right. */
  aimDir: number;
  /** 0..1. */
  power01: number;
  limb: KickLimb | null;
  /** Fastest limb speed this frame, torso heights per second (after fallback gain). */
  speed: number;
  tracked: boolean;
  /** True while waiting for the refractory / re-arm after a kick. */
  locked: boolean;
}

interface Sample {
  t: number;
  x: number;
  y: number;
}

interface LimbTrack {
  limb: KickLimb | null;
  samples: Sample[];
}

const LIMB_INDEX: Record<KickLimb, Record<KickFoot, number>> = {
  ankle: { left: PoseIndex.leftAnkle, right: PoseIndex.rightAnkle },
  knee: { left: PoseIndex.leftKnee, right: PoseIndex.rightKnee },
  wrist: { left: PoseIndex.leftWrist, right: PoseIndex.rightWrist },
};

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Aim from a swing vector (screen coordinates). Horizontal swings aim sideways; vertical swings aim centre. */
export function aimFromSwing(dx: number, dy: number, centerDeadzone = DEFAULT_KICK.centerDeadzone): number {
  const len = Math.hypot(dx, dy);
  if (len <= 1e-6) return 0;
  const h = dx / len;
  if (Math.abs(h) < centerDeadzone) return 0;
  // rescale so the deadzone edge starts at 0 and a pure sideways swing reaches +-1
  const mag = (Math.abs(h) - centerDeadzone) / (1 - centerDeadzone);
  return clamp(Math.sign(h) * mag, -1, 1);
}

/**
 * F-7 kick / foot-swing detector. Camera-distance invariant: positions are normalised by
 * baseline.torsoHeight. Uses ankles when visible; when ankles are cropped (coffee table), falls
 * back to knees, then wrists (Designer's body_parts_enabled lists ankles, knees and wrists).
 */
export class KickDetector {
  readonly config: KickConfig;
  private difficulty: Difficulty;
  private tracks: Record<KickFoot, LimbTrack> = { left: { limb: null, samples: [] }, right: { limb: null, samples: [] } };
  private firedAtMs: number | null = null;
  private awaitingRearm = false;
  private lastTrackedMs: number | null = null;

  constructor(difficulty: Difficulty = "family_standard", config: Partial<KickConfig> = {}) {
    this.difficulty = difficulty;
    this.config = { ...DEFAULT_KICK, ...config, tiers: { ...DEFAULT_KICK.tiers, ...(config.tiers ?? {}) } };
  }

  get tier(): KickTier {
    return this.config.tiers[this.difficulty];
  }

  get currentDifficulty(): Difficulty {
    return this.difficulty;
  }

  setDifficulty(d: Difficulty): void {
    this.difficulty = d;
  }

  reset(): void {
    this.tracks = { left: { limb: null, samples: [] }, right: { limb: null, samples: [] } };
    this.firedAtMs = null;
    this.awaitingRearm = false;
    this.lastTrackedMs = null;
  }

  /** Pick the limb pair to track: both ankles if visible, else both knees, else both wrists. */
  private chooseLimb(pose: StagePose): KickLimb | null {
    const vis = (i: number) => {
      const l: StageLandmark | undefined = pose[i];
      return !!l && l.visibility >= this.config.minVisibility;
    };
    for (const limb of ["ankle", "knee", "wrist"] as KickLimb[]) {
      if (vis(LIMB_INDEX[limb].left) || vis(LIMB_INDEX[limb].right)) return limb;
    }
    return null;
  }

  update(pose: StagePose | null, baseline: CalibrationBaseline | null, tMs: number): KickState {
    const cfg = this.config;
    const none = (tracked: boolean): KickState => ({
      justKicked: false,
      foot: null,
      aimDir: 0,
      power01: 0,
      limb: null,
      speed: 0,
      tracked,
      locked: this.locked(tMs),
    });
    if (!pose || pose.length < 33 || !baseline || !(baseline.torsoHeight > 0)) {
      const inGrace = this.lastTrackedMs !== null && tMs - this.lastTrackedMs <= cfg.lostGraceMs;
      if (!inGrace) this.clearTracks();
      return none(inGrace);
    }
    const limb = this.chooseLimb(pose);
    if (!limb) {
      const inGrace = this.lastTrackedMs !== null && tMs - this.lastTrackedMs <= cfg.lostGraceMs;
      if (!inGrace) this.clearTracks();
      return none(inGrace);
    }
    if (this.lastTrackedMs !== null && tMs - this.lastTrackedMs > cfg.lostGraceMs) this.clearTracks();
    this.lastTrackedMs = tMs;

    const torso = baseline.torsoHeight;
    const gain = cfg.fallbackSpeedGain[limb];
    const tier = this.tier;

    let best: { foot: KickFoot; speed: number; dx: number; dy: number } | null = null;
    let maxSpeed = 0;
    for (const foot of ["left", "right"] as KickFoot[]) {
      const tr = this.tracks[foot];
      const l = pose[LIMB_INDEX[limb][foot]];
      if (!l || l.visibility < cfg.minVisibility) {
        tr.samples = [];
        tr.limb = null;
        continue;
      }
      if (tr.limb !== limb) {
        tr.samples = [];
        tr.limb = limb;
      }
      tr.samples.push({ t: tMs, x: l.x / torso, y: l.y / torso });
      // keep a little more than the window
      while (tr.samples.length > 2 && tMs - tr.samples[1]!.t > cfg.velocityWindowMs) tr.samples.shift();
      // oldest sample at least ~half a window back, within the window
      let ref: Sample | null = null;
      for (const s of tr.samples) {
        if (s.t >= tMs) break;
        if (tMs - s.t <= cfg.velocityWindowMs) {
          ref = s;
          break;
        }
      }
      if (!ref || tMs - ref.t < cfg.velocityWindowMs * 0.5) continue;
      const dt = (tMs - ref.t) / 1000;
      const dx = l.x / torso - ref.x;
      const dy = l.y / torso - ref.y;
      const disp = Math.hypot(dx, dy);
      const speed = (disp / dt) * gain;
      if (speed > maxSpeed) maxSpeed = speed;
      if (speed >= tier.minSpeed && disp * gain >= cfg.minDisplacement) {
        if (!best || speed > best.speed) best = { foot, speed, dx, dy };
      }
    }

    let justKicked = false;
    let firedFoot: KickFoot | null = null;
    let aim = 0;
    let power = 0;
    if (this.awaitingRearm && this.firedAtMs !== null && tMs - this.firedAtMs >= cfg.refractoryMs && maxSpeed < tier.minSpeed * cfg.rearmSpeedFraction) {
      this.awaitingRearm = false;
    }
    if (best && !this.locked(tMs)) {
      justKicked = true;
      firedFoot = best.foot;
      aim = aimFromSwing(best.dx, best.dy, cfg.centerDeadzone);
      power = clamp((best.speed - tier.minSpeed) / (tier.minSpeed * (cfg.fullPowerSpeedMult - 1)), 0, 1);
      this.firedAtMs = tMs;
      this.awaitingRearm = true;
    }
    return {
      justKicked,
      foot: firedFoot,
      aimDir: justKicked ? aim : 0,
      power01: power,
      limb: justKicked ? limb : null,
      speed: maxSpeed,
      tracked: true,
      locked: this.locked(tMs),
    };
  }

  private locked(tMs: number): boolean {
    if (this.firedAtMs === null) return false;
    return this.awaitingRearm || tMs - this.firedAtMs < this.config.refractoryMs;
  }

  private clearTracks(): void {
    this.tracks = { left: { limb: null, samples: [] }, right: { limb: null, samples: [] } };
  }
}
