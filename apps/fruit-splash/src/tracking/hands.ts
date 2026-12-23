import { HAND_TUNABLES, TRACKING_DEFAULTS } from "./config.ts";
import { toStage } from "./mirror.ts";
import { PointSmoother } from "./smooth.ts";
import { TrailBuffer } from "./trail.ts";
import {
  HAND_IDS,
  HAND_OWNER,
  PoseIndex,
  type HandId,
  type HandState,
  type Landmark,
  type SliceMode,
  type SliceSegment,
  type StagePoint,
} from "./types.ts";

export interface SliceTrackerOptions {
  mode?: SliceMode;
  /** Overrides the mode threshold. */
  sliceVelocityPxS?: number;
  teleportMaxJumpPx?: number;
  trailLifetimeMs?: number;
  maxGapMs?: number;
  smoothingTauMs?: number;
}

export function sliceThreshold(mode: SliceMode): number {
  return mode === "toddler" ? HAND_TUNABLES.toddlerSliceVelocityPxS : HAND_TUNABLES.arcadeSliceVelocityPxS;
}

/** Velocity gate: resting hands below the threshold do not slice. */
export function passesVelocityGate(velocityPxS: number, thresholdPxS: number): boolean {
  return velocityPxS >= thresholdPxS;
}

/** Teleport guard: a single-frame jump strictly above the max is a discontinuity. */
export function isTeleport(jumpPx: number, maxJumpPx: number): boolean {
  return jumpPx > maxJumpPx;
}

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

export interface HandSample {
  point: StagePoint;
  source: "index" | "wrist" | "blend";
}

/**
 * Picks the hand point from a mirrored-to-stage pose: index tip when its
 * visibility is high, wrist when low, linearly blended in between so a
 * visibility flicker does not jump the point. Null when the hand is not visible.
 */
export function sampleHand(pose: readonly Landmark[], side: "left" | "right"): HandSample | null {
  const wrist = pose[side === "left" ? PoseIndex.leftWrist : PoseIndex.rightWrist];
  const index = pose[side === "left" ? PoseIndex.leftIndex : PoseIndex.rightIndex];
  if (!wrist) return null;
  const wv = wrist.visibility ?? 1;
  const iv = index ? (index.visibility ?? 1) : 0;
  if (Math.max(wv, iv) < TRACKING_DEFAULTS.minHandVisibility) return null;
  const w = toStage(wrist);
  if (!index) return { point: w, source: "wrist" };
  const { indexVisibilityHigh: hi, indexVisibilityLow: lo } = TRACKING_DEFAULTS;
  const k = clamp01((iv - lo) / (hi - lo));
  const tip = toStage(index);
  if (k >= 1) return { point: tip, source: "index" };
  if (k <= 0) return { point: w, source: "wrist" };
  return { point: { x: w.x + (tip.x - w.x) * k, y: w.y + (tip.y - w.y) * k }, source: "blend" };
}

interface HandTrack {
  smoother: PointSmoother;
  trail: TrailBuffer;
  prev: { p: StagePoint; t: number } | null;
  lastSeenMs: number;
  presentLastFrame: boolean;
}

export interface DirectSample {
  point: StagePoint | null;
  t: number;
}

/**
 * Tracks up to 4 hand slots and turns positions into trails and slice segments.
 * Input is either slotted poses (update) or direct per-hand points (updateDirect, used by mouse).
 */
export class SliceTracker {
  private tracks = new Map<HandId, HandTrack>();
  private threshold: number;
  private mode: SliceMode;
  readonly teleportMaxJumpPx: number;
  readonly trailLifetimeMs: number;
  private readonly maxGapMs: number;
  private readonly tauMs: number;

  constructor(opts: SliceTrackerOptions = {}) {
    this.mode = opts.mode ?? "arcade";
    this.threshold = opts.sliceVelocityPxS ?? sliceThreshold(this.mode);
    this.teleportMaxJumpPx = opts.teleportMaxJumpPx ?? TRACKING_DEFAULTS.teleportMaxJumpPx;
    this.trailLifetimeMs = opts.trailLifetimeMs ?? HAND_TUNABLES.trailLifetimeMs;
    this.maxGapMs = opts.maxGapMs ?? TRACKING_DEFAULTS.maxGapMs;
    this.tauMs = opts.smoothingTauMs ?? TRACKING_DEFAULTS.smoothingTauMs;
    for (const id of HAND_IDS) {
      this.tracks.set(id, {
        smoother: new PointSmoother(this.tauMs),
        trail: new TrailBuffer(this.trailLifetimeMs),
        prev: null,
        lastSeenMs: -Infinity,
        presentLastFrame: false,
      });
    }
  }

  get sliceVelocityPxS(): number {
    return this.threshold;
  }

  setMode(mode: SliceMode): void {
    this.mode = mode;
    this.threshold = sliceThreshold(mode);
  }

  getMode(): SliceMode {
    return this.mode;
  }

  /** Camera/fixture path: poses already assigned to player slots. */
  update(slots: readonly [readonly Landmark[] | null, readonly Landmark[] | null], tMs: number): { hands: HandState[]; segments: SliceSegment[] } {
    const samples = new Map<HandId, DirectSample>();
    for (const id of HAND_IDS) {
      const owner = HAND_OWNER[id];
      const pose = slots[owner.player];
      const s = pose ? sampleHand(pose, owner.side) : null;
      samples.set(id, { point: s?.point ?? null, t: tMs });
      if (s) this.sourceHint.set(id, s.source);
    }
    return this.step(samples, tMs, true);
  }

  private sourceHint = new Map<HandId, "index" | "wrist" | "blend">();

  /** Direct path (mouse): points already in stage pixels, no smoothing applied. */
  updateDirect(samples: Partial<Record<HandId, StagePoint | null>>, tMs: number): { hands: HandState[]; segments: SliceSegment[] } {
    const m = new Map<HandId, DirectSample>();
    for (const id of HAND_IDS) m.set(id, { point: samples[id] ?? null, t: tMs });
    return this.step(m, tMs, false);
  }

  private step(samples: Map<HandId, DirectSample>, tMs: number, smooth: boolean): { hands: HandState[]; segments: SliceSegment[] } {
    const hands: HandState[] = [];
    const segments: SliceSegment[] = [];
    for (const id of HAND_IDS) {
      const tr = this.tracks.get(id)!;
      const raw = samples.get(id)?.point ?? null;
      let position: StagePoint | null = null;
      let velocity = 0;
      let slicing = false;
      let teleported = false;

      if (raw) {
        const gap = tMs - tr.lastSeenMs;
        const reentry = !tr.presentLastFrame && tr.prev !== null && gap > this.maxGapMs;
        if (!tr.presentLastFrame) tr.smoother.reset();
        position = smooth ? tr.smoother.filter(raw, tMs) : { ...raw };

        if (tr.prev && !reentry) {
          const dt = (tMs - tr.prev.t) / 1000;
          const jump = Math.hypot(position.x - tr.prev.p.x, position.y - tr.prev.p.y);
          if (isTeleport(jump, this.teleportMaxJumpPx)) {
            teleported = true;
            tr.trail.clear();
          } else if (dt > 0) {
            velocity = jump / dt;
            slicing = passesVelocityGate(velocity, this.threshold);
            if (slicing) {
              segments.push({ prev: { ...tr.prev.p }, curr: { ...position }, velocityPxS: velocity, handId: id });
            }
          }
        } else if (reentry) {
          tr.trail.clear();
        }
        tr.trail.push({ ...position, t: tMs });
        tr.prev = { p: { ...position }, t: tMs };
        tr.lastSeenMs = tMs;
        tr.presentLastFrame = true;
      } else {
        tr.presentLastFrame = false;
        if (tMs - tr.lastSeenMs > this.maxGapMs) {
          tr.trail.clear();
          tr.prev = null;
        }
      }
      tr.trail.expire(tMs);

      hands.push({
        id,
        player: HAND_OWNER[id].player,
        present: raw !== null,
        position,
        velocityPxS: velocity,
        slicing,
        teleported,
        source: raw ? (smooth ? (this.sourceHint.get(id) ?? "wrist") : "pointer") : null,
        trail: tr.trail.snapshot(),
      });
    }
    return { hands, segments };
  }

  reset(): void {
    for (const tr of this.tracks.values()) {
      tr.smoother.reset();
      tr.trail.clear();
      tr.prev = null;
      tr.lastSeenMs = -Infinity;
      tr.presentLastFrame = false;
    }
  }
}
