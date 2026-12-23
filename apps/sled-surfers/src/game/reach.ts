import { RIDER, SPAWN } from "./config.ts";
import { HITBOXES, halfWidthLane } from "./collision.ts";

/** Closed interval of rider centre positions, lane units. */
export type Interval = [number, number];

export interface Blocker {
  kind: keyof typeof HITBOXES;
  laneX: number;
}

/** Rider centre positions in a row where no solid obstacle is hit, shrunk by `margin` on each side. */
export function clearIntervals(obstacles: readonly Blocker[], margin: number): Interval[] {
  const blocked: Interval[] = obstacles
    .map((o): Interval => {
      const reach = RIDER.halfWidthLane + halfWidthLane(o.kind) + margin;
      return [o.laneX - reach, o.laneX + reach];
    })
    .sort((a, b) => a[0] - b[0]);
  const clear: Interval[] = [];
  let cursor: number = RIDER.minLaneX;
  for (const [lo, hi] of blocked) {
    if (lo > cursor) clear.push([cursor, Math.min(lo, RIDER.maxLaneX)]);
    cursor = Math.max(cursor, hi);
    if (cursor >= RIDER.maxLaneX) break;
  }
  if (cursor < RIDER.maxLaneX) clear.push([cursor, RIDER.maxLaneX]);
  return clear.filter(([a, b]) => b - a >= SPAWN.clearLaneMargin);
}

/** Largest lateral move needed to get from some point in `from` into `to`. */
export function worstMove(from: readonly Interval[], to: readonly Interval[]): number {
  let worst = 0;
  for (const [lo, hi] of from) {
    for (const x of [lo, hi]) {
      let best = Infinity;
      for (const [a, b] of to) {
        const d = x < a ? a - x : x > b ? x - b : 0;
        best = Math.min(best, d);
      }
      worst = Math.max(worst, best);
    }
  }
  return worst;
}
