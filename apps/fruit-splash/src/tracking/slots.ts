import { TRACKING_DEFAULTS } from "./config.ts";
import { toStage } from "./mirror.ts";
import { PoseIndex, type Landmark, type PlayerSlot, type StagePoint } from "./types.ts";

/** Torso centroid in stage pixels: shoulders, falling back to hips, then all landmarks. */
export function torsoCentroid(pose: readonly Landmark[]): StagePoint {
  const pick = (idx: number[]): Landmark[] =>
    idx.map((i) => pose[i]).filter((l): l is Landmark => !!l && (l.visibility ?? 1) >= 0.3);
  let pts = pick([PoseIndex.leftShoulder, PoseIndex.rightShoulder]);
  if (pts.length === 0) pts = pick([PoseIndex.leftHip, PoseIndex.rightHip]);
  if (pts.length === 0) pts = [...pose];
  const mapped = pts.map(toStage);
  const n = Math.max(1, mapped.length);
  return {
    x: mapped.reduce((s, p) => s + p.x, 0) / n,
    y: mapped.reduce((s, p) => s + p.y, 0) / n,
  };
}

interface SlotMemory {
  centroid: StagePoint | null;
  lastSeenMs: number;
}

export interface SlotAssignment {
  /** Pose assigned to each slot this frame, or null. */
  slots: [readonly Landmark[] | null, readonly Landmark[] | null];
  centroids: [StagePoint | null, StagePoint | null];
}

const dist = (a: StagePoint, b: StagePoint): number => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * Assigns up to 2 poses to persistent Player 0 / Player 1 slots.
 * - Remembered slots are matched to the nearest pose (global minimum cost over
 *   the at most 2x2 possibilities), so players keep their slot even when
 *   MediaPipe returns them in a different order.
 * - Unmatched poses fill free slots left-to-right by centroid x.
 * - A slot remembers its last centroid for slotMemoryMs after its player leaves,
 *   so a re-entering player gets their old slot (and hand colours) back.
 */
export class SlotAssigner {
  private memory: [SlotMemory, SlotMemory] = [
    { centroid: null, lastSeenMs: -Infinity },
    { centroid: null, lastSeenMs: -Infinity },
  ];
  private readonly memoryMs: number;

  constructor(memoryMs: number = TRACKING_DEFAULTS.slotMemoryMs) {
    this.memoryMs = memoryMs;
  }

  assign(poses: readonly (readonly Landmark[])[], tMs: number): SlotAssignment {
    const valid = poses.filter((p) => p.length > 0).slice(0, 2);
    const cents = valid.map(torsoCentroid);
    const result: [number | null, number | null] = [null, null];
    const usedPose = new Set<number>();

    for (const s of [0, 1] as const) {
      if (this.memory[s].centroid && tMs - this.memory[s].lastSeenMs > this.memoryMs) {
        this.memory[s] = { centroid: null, lastSeenMs: -Infinity };
      }
    }
    const remembered = ([0, 1] as const).filter((s) => this.memory[s].centroid !== null);

    // Global nearest matching between remembered slots and poses.
    type Pair = { slot: PlayerSlot; pose: number; d: number };
    const pairs: Pair[] = [];
    for (const s of remembered) {
      cents.forEach((c, i) => pairs.push({ slot: s, pose: i, d: dist(this.memory[s].centroid!, c) }));
    }
    if (remembered.length === 2 && cents.length === 2) {
      const straight = pairs.find((p) => p.slot === 0 && p.pose === 0)!.d + pairs.find((p) => p.slot === 1 && p.pose === 1)!.d;
      const crossed = pairs.find((p) => p.slot === 0 && p.pose === 1)!.d + pairs.find((p) => p.slot === 1 && p.pose === 0)!.d;
      const chosen = straight <= crossed ? [[0, 0], [1, 1]] : [[0, 1], [1, 0]];
      for (const [s, i] of chosen) {
        result[s as PlayerSlot] = i!;
        usedPose.add(i!);
      }
    } else {
      pairs.sort((a, b) => a.d - b.d || a.slot - b.slot || a.pose - b.pose);
      const usedSlot = new Set<number>();
      for (const p of pairs) {
        if (usedSlot.has(p.slot) || usedPose.has(p.pose)) continue;
        result[p.slot] = p.pose;
        usedSlot.add(p.slot);
        usedPose.add(p.pose);
      }
    }

    // Remaining poses -> free slots, left-to-right.
    const rest = cents.map((c, i) => ({ c, i })).filter((p) => !usedPose.has(p.i)).sort((a, b) => a.c.x - b.c.x || a.i - b.i);
    const freeSlots = ([0, 1] as const).filter((s) => result[s] === null);
    rest.forEach((p, k) => {
      const s = freeSlots[k];
      if (s !== undefined) result[s] = p.i;
    });

    const out: SlotAssignment = { slots: [null, null], centroids: [null, null] };
    for (const s of [0, 1] as const) {
      const i = result[s];
      if (i === null) continue;
      out.slots[s] = valid[i]!;
      out.centroids[s] = cents[i]!;
      this.memory[s] = { centroid: cents[i]!, lastSeenMs: tMs };
    }
    return out;
  }

  reset(): void {
    this.memory = [
      { centroid: null, lastSeenMs: -Infinity },
      { centroid: null, lastSeenMs: -Infinity },
    ];
  }
}
