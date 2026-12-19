import { MIN_VISIBILITY, PoseIndex, poseMetrics, type StagePose } from "./types.ts";

export interface GestureConfig {
  /** armsOut: max vertical distance of each wrist from its shoulder, as a fraction of torso height. */
  armsOutShoulderBand: number;
  /** armsOut: each wrist must be at least this far outside its own shoulder, as a fraction of shoulder width. */
  armsOutExtension: number;
  /** armsOut hold before it fires. */
  armsOutHoldMs: number;
  /** handsUp: both wrists must be above the nose by at least this fraction of torso height. */
  handsUpMargin: number;
  /** handsUp hold before it fires. */
  handsUpHoldMs: number;
  /** Minimum visibility for wrists, shoulders and nose. */
  minVisibility: number;
  /** A pose dropout shorter than this does not break a hold. */
  dropoutGraceMs: number;
}

export const DEFAULT_GESTURES: GestureConfig = {
  armsOutShoulderBand: 0.45,
  armsOutExtension: 0.35,
  armsOutHoldMs: 600,
  handsUpMargin: 0,
  handsUpHoldMs: 800,
  minVisibility: MIN_VISIBILITY,
  dropoutGraceMs: 150,
};

export interface GestureFlags {
  /** Instantaneous pose matches arms-out (before hold). */
  armsOutPose: boolean;
  /** Instantaneous pose matches hands-up (before hold). */
  handsUpPose: boolean;
}

export interface GestureEvents {
  /** armsOut hold completed this frame (fires once per hold). Start / resume / confirm. */
  armsOut: boolean;
  /** handsUp hold completed this frame (fires once per hold). Pause / back to hub. */
  handsUp: boolean;
  /** 0..1 progress of the current armsOut hold. */
  armsOutProgress: number;
  /** 0..1 progress of the current handsUp hold. */
  handsUpProgress: number;
  flags: GestureFlags;
}

/** Instantaneous pose checks, no timing. */
export function detectGesturePose(pose: StagePose | null, config: Partial<GestureConfig> = {}): GestureFlags {
  const cfg = { ...DEFAULT_GESTURES, ...config };
  const none = { armsOutPose: false, handsUpPose: false };
  if (!pose) return none;
  const m = poseMetrics(pose);
  if (!m) return none;
  const lw = pose[PoseIndex.leftWrist]!;
  const rw = pose[PoseIndex.rightWrist]!;
  const ls = pose[PoseIndex.leftShoulder]!;
  const rs = pose[PoseIndex.rightShoulder]!;
  const v = cfg.minVisibility;
  if (lw.visibility < v || rw.visibility < v) return none;

  let handsUpPose = false;
  if (m.nose.visibility >= v) {
    const limit = m.nose.y - cfg.handsUpMargin * m.torsoHeight;
    handsUpPose = lw.y < limit && rw.y < limit;
  }

  let armsOutPose = false;
  if (ls.visibility >= v && rs.visibility >= v && m.torsoHeight > 0) {
    const band = cfg.armsOutShoulderBand * m.torsoHeight;
    const shoulderWidth = Math.abs(ls.x - rs.x);
    const ext = cfg.armsOutExtension * shoulderWidth;
    const levelL = Math.abs(lw.y - ls.y) <= band;
    const levelR = Math.abs(rw.y - rs.y) <= band;
    // Each wrist is outside its own shoulder, whichever side of the image that shoulder is on.
    const outL = Math.abs(lw.x - m.centerX) >= Math.abs(ls.x - m.centerX) + ext;
    const outR = Math.abs(rw.x - m.centerX) >= Math.abs(rs.x - m.centerX) + ext;
    // Wrists must be below the nose so a raised-arm T or Y does not count, and hands-up never counts as arms-out.
    const belowHead = lw.y > m.nose.y && rw.y > m.nose.y;
    armsOutPose = levelL && levelR && outL && outR && belowHead && !handsUpPose;
  }
  return { armsOutPose, handsUpPose };
}

class Hold {
  private startMs: number | null = null;
  private lastActiveMs: number | null = null;
  private fired = false;
  private readonly holdMs: number;
  private readonly graceMs: number;

  constructor(holdMs: number, graceMs: number) {
    this.holdMs = holdMs;
    this.graceMs = graceMs;
  }

  /** Returns [firedNow, progress]. Fires once per continuous hold; must release before it can fire again. */
  update(active: boolean, tMs: number): [boolean, number] {
    if (active) {
      if (this.startMs === null) this.startMs = tMs;
      this.lastActiveMs = tMs;
    } else if (this.startMs !== null) {
      if (this.lastActiveMs === null || tMs - this.lastActiveMs > this.graceMs) {
        this.startMs = null;
        this.lastActiveMs = null;
        this.fired = false;
        return [false, 0];
      }
      // brief dropout: keep the hold, do not advance or release
    }
    if (this.startMs === null) return [false, 0];
    const held = (this.lastActiveMs ?? tMs) - this.startMs;
    const progress = this.holdMs <= 0 ? 1 : Math.min(1, held / this.holdMs);
    if (!this.fired && held >= this.holdMs) {
      this.fired = true;
      return [true, 1];
    }
    return [false, progress];
  }

  reset(): void {
    this.startMs = null;
    this.lastActiveMs = null;
    this.fired = false;
  }
}

/** Stateful hold-debounced gesture detector over the active player's smoothed pose. */
export class GestureDetector {
  private readonly cfg: GestureConfig;
  private readonly arms: Hold;
  private readonly up: Hold;

  constructor(config: Partial<GestureConfig> = {}) {
    this.cfg = { ...DEFAULT_GESTURES, ...config };
    this.arms = new Hold(this.cfg.armsOutHoldMs, this.cfg.dropoutGraceMs);
    this.up = new Hold(this.cfg.handsUpHoldMs, this.cfg.dropoutGraceMs);
  }

  update(pose: StagePose | null, tMs: number): GestureEvents {
    const flags = detectGesturePose(pose, this.cfg);
    const [armsOut, armsOutProgress] = this.arms.update(flags.armsOutPose, tMs);
    const [handsUp, handsUpProgress] = this.up.update(flags.handsUpPose, tMs);
    return { armsOut, handsUp, armsOutProgress, handsUpProgress, flags };
  }

  reset(): void {
    this.arms.reset();
    this.up.reset();
  }
}

export type KeyAction = "confirm" | "pause" | "exit" | null;

/**
 * Keyboard fallback. Enter/Space = confirm/start (armsOut), P = pause (handsUp), Escape = exit.
 * Backspace is treated as exit too, matching the F-1 hub shortcut.
 */
export function keyAction(key: string): KeyAction {
  if (key === "Enter" || key === " " || key === "Spacebar") return "confirm";
  if (key === "p" || key === "P") return "pause";
  if (key === "Escape" || key === "Backspace") return "exit";
  return null;
}
