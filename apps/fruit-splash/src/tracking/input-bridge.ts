import { TRACKING_DEFAULTS } from "./config.ts";
import { SliceTracker, type SliceTrackerOptions } from "./hands.ts";
import { SlotAssigner } from "./slots.ts";
import type { HandFrame, HandId, MultiPoseDetector, PlayerSlot, StagePoint } from "./types.ts";

export type BridgeSource = "camera" | "fixture" | "mouse";

/** Minimal view of MousePointer.snapshot(). */
export interface PointerSnapshotLike {
  position: { x: number; y: number } | null;
  hovering: boolean;
}

export interface BridgeOptions extends SliceTrackerOptions {
  slotMemoryMs?: number;
  mouseIdleMs?: number;
}

/**
 * Unifies camera poses, fixture poses and the mouse pointer into one HandFrame.
 * - camera / fixture: detector -> slot assignment -> per-slot hands -> tracker.
 * - mouse: pointer position drives hand_0_left directly (already in stage pixels).
 */
export class HandInputBridge {
  readonly source: BridgeSource;
  private readonly detector: MultiPoseDetector | null;
  private readonly slots: SlotAssigner;
  private readonly tracker: SliceTracker;
  private readonly mouseIdleMs: number;
  private lastMouse: { p: StagePoint; movedAt: number } | null = null;
  lastFrame: HandFrame;

  constructor(source: BridgeSource, detector: MultiPoseDetector | null, opts: BridgeOptions = {}) {
    if (source !== "mouse" && !detector) throw new Error(`${source} bridge needs a detector`);
    this.source = source;
    this.detector = detector;
    this.slots = new SlotAssigner(opts.slotMemoryMs);
    this.tracker = new SliceTracker(opts);
    this.mouseIdleMs = opts.mouseIdleMs ?? TRACKING_DEFAULTS.mouseIdleMs;
    this.lastFrame = emptyFrame(0);
  }

  get sliceTracker(): SliceTracker {
    return this.tracker;
  }

  /** Pose sources. */
  updatePoses(tMs: number): HandFrame {
    if (!this.detector) throw new Error("pose bridge has no detector");
    const raw = this.detector.detect(tMs);
    const a = this.slots.assign(raw.poses, tMs);
    const r = this.tracker.update(a.slots, tMs);
    const players = ([0, 1] as const).filter((s) => a.slots[s] !== null) as PlayerSlot[];
    this.lastFrame = { t: tMs, hands: r.hands, segments: r.segments, players };
    return this.lastFrame;
  }

  /** Mouse source: the pointer acts as hand_0_left. */
  updateMouse(pointer: PointerSnapshotLike, tMs: number): HandFrame {
    let point: StagePoint | null = null;
    if (pointer.position && pointer.hovering) {
      const p = { x: pointer.position.x, y: pointer.position.y };
      if (!this.lastMouse || this.lastMouse.p.x !== p.x || this.lastMouse.p.y !== p.y) {
        this.lastMouse = { p, movedAt: tMs };
      }
      if (tMs - this.lastMouse.movedAt <= this.mouseIdleMs) point = p;
    } else {
      this.lastMouse = null;
    }
    const samples: Partial<Record<HandId, StagePoint | null>> = { hand_0_left: point };
    const r = this.tracker.updateDirect(samples, tMs);
    this.lastFrame = { t: tMs, hands: r.hands, segments: r.segments, players: point ? [0] : [] };
    return this.lastFrame;
  }
}

export function emptyFrame(t: number): HandFrame {
  return { t, hands: [], segments: [], players: [] };
}
