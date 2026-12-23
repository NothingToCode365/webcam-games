import { selectForegroundPose, type PlayZoneConfig, type PoseScore } from "../tracking/foreground.ts";
import { PoseSmoother } from "../tracking/smooth.ts";
import { poseMetrics, type StagePose } from "../tracking/types.ts";

export type SlotId = "p1" | "p2";

export interface TwoPlayerTrackerConfig {
  /** Stage centre line. Left of it is P1, right of it is P2. */
  centerX: number;
  /** Half-width of the centre deadzone in px. A slot keeps its player until the player crosses this far past the centre. */
  hysteresisPx: number;
  /** Per-slot hold after the slot's player disappears. */
  dropoutGraceMs: number;
  /** Max distance (px) for a candidate to be treated as the same person as last frame's slot occupant. */
  stickinessPx: number;
  playZone?: Partial<PlayZoneConfig>;
  smoothingTauMs?: number;
}

export const DEFAULT_TWO_PLAYER: TwoPlayerTrackerConfig = {
  centerX: 960,
  hysteresisPx: 100,
  dropoutGraceMs: 600,
  stickinessPx: 300,
};

export interface SlotState {
  /** Smoothed pose, or null when the slot is empty (after grace). */
  pose: StagePose | null;
  /** True while the slot's player is detected this frame. */
  present: boolean;
  /** True while holding the last pose during dropout grace. */
  held: boolean;
  centerX: number | null;
}

export interface TwoPlayerFrame {
  p1: StagePose | null;
  p2: StagePose | null;
  slots: Record<SlotId, SlotState>;
  /** Foreground candidates that passed the F-2 filters (after seated-bystander rejection), largest first. */
  candidates: StagePose[];
}

interface SlotMemory {
  centerX: number;
  lastSeenMs: number;
  lastPose: StagePose | null;
}

/**
 * Assigns up to two foreground standing players to lane-locked slots:
 * P1 = left half, P2 = right half. Pure of DOM.
 */
export class TwoPlayerSlotTracker {
  readonly config: TwoPlayerTrackerConfig;
  private readonly mem: Record<SlotId, SlotMemory | null> = { p1: null, p2: null };
  private readonly smoothers: Record<SlotId, PoseSmoother>;

  constructor(config: Partial<TwoPlayerTrackerConfig> = {}) {
    this.config = { ...DEFAULT_TWO_PLAYER, ...config };
    const tau = config.smoothingTauMs !== undefined ? { tauMs: config.smoothingTauMs } : {};
    this.smoothers = { p1: new PoseSmoother(tau), p2: new PoseSmoother(tau) };
  }

  reset(): void {
    this.mem.p1 = null;
    this.mem.p2 = null;
    this.smoothers.p1.reset();
    this.smoothers.p2.reset();
  }

  update(poses: readonly StagePose[], tMs: number): TwoPlayerFrame {
    const cfg = this.config;
    const fg = selectForegroundPose(poses, cfg.playZone ?? {}, null, tMs);
    const eligible = fg.scores.filter((s: PoseScore) => s.rejected === null);
    const anyStanding = eligible.some((s) => !s.seated);
    // Seated couch bystanders: rejected outright when anyone standing is present.
    const pool = eligible.filter((s) => !(s.seated && anyStanding));
    pool.sort((a, b) => b.metrics.torsoHeight - a.metrics.torsoHeight);
    const chosen = pool.slice(0, 2).map((s) => ({ index: s.index, x: s.metrics.centerX, pose: poses[s.index]! }));

    const assign: Record<SlotId, (typeof chosen)[number] | null> = { p1: null, p2: null };

    // 1. Stickiness: keep a candidate with the slot it occupied last frame if it is still nearby.
    const taken = new Set<number>();
    for (const slot of ["p1", "p2"] as SlotId[]) {
      const m = this.mem[slot];
      if (!m || tMs - m.lastSeenMs > cfg.dropoutGraceMs + 500) continue;
      let best: (typeof chosen)[number] | null = null;
      for (const c of chosen) {
        if (taken.has(c.index)) continue;
        const d = Math.abs(c.x - m.centerX);
        if (d <= cfg.stickinessPx && (!best || d < Math.abs(best.x - m.centerX))) best = c;
      }
      if (best) {
        // Only keep the slot if the player has not crossed clearly into the other half.
        const crossedToP2 = slot === "p1" && best.x > cfg.centerX + cfg.hysteresisPx;
        const crossedToP1 = slot === "p2" && best.x < cfg.centerX - cfg.hysteresisPx;
        if (!crossedToP2 && !crossedToP1) {
          assign[slot] = best;
          taken.add(best.index);
        }
      }
    }

    // 2. Remaining candidates go to the side they stand on; inside the deadzone, to the nearer free slot.
    const rest = chosen.filter((c) => !taken.has(c.index)).sort((a, b) => a.x - b.x);
    for (const c of rest) {
      let want: SlotId;
      if (c.x < cfg.centerX - cfg.hysteresisPx) want = "p1";
      else if (c.x > cfg.centerX + cfg.hysteresisPx) want = "p2";
      else want = c.x < cfg.centerX ? "p1" : "p2";
      if (assign[want]) {
        const other: SlotId = want === "p1" ? "p2" : "p1";
        if (!assign[other]) want = other;
        else continue;
      }
      assign[want] = c;
    }

    const slots = {} as Record<SlotId, SlotState>;
    for (const slot of ["p1", "p2"] as SlotId[]) {
      const c = assign[slot];
      if (c) {
        const prev = this.mem[slot];
        if (!prev || tMs - prev.lastSeenMs > cfg.dropoutGraceMs + 500) this.smoothers[slot].reset();
        const smoothed = this.smoothers[slot].filter(c.pose, tMs);
        this.mem[slot] = { centerX: c.x, lastSeenMs: tMs, lastPose: smoothed };
        slots[slot] = { pose: smoothed, present: true, held: false, centerX: c.x };
      } else {
        const m = this.mem[slot];
        if (m && m.lastPose && tMs - m.lastSeenMs <= cfg.dropoutGraceMs) {
          slots[slot] = { pose: m.lastPose, present: false, held: true, centerX: m.centerX };
        } else {
          if (m && tMs - m.lastSeenMs > cfg.dropoutGraceMs) this.mem[slot] = null;
          slots[slot] = { pose: null, present: false, held: false, centerX: null };
        }
      }
    }
    return { p1: slots.p1.pose, p2: slots.p2.pose, slots, candidates: chosen.map((c) => c.pose) };
  }
}

export function poseCenterX(pose: StagePose): number | null {
  return poseMetrics(pose)?.centerX ?? null;
}
