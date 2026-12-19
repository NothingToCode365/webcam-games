import type { LaneIndex } from "../../tracking/lanes.ts";
import type { ObstacleKind } from "./tunables.ts";
import { TUNABLES } from "./tunables.ts";

/** Designer track geometry (MESSY-28): linear in screen y. */
export const VP_Y = 560;
export const NEAR_Y = 1080;
export const FAR_Y = TUNABLES.spawnY;
export const ACTION_Y = TUNABLES.actionLineY;
export const LANE_CENTERS_NEAR: readonly number[] = [420, 960, 1500];
export const LANE_EDGES_NEAR: readonly number[] = [150, 690, 1230, 1770];

/** depth d = (y - 560) / (1080 - 560) */
export function depthAtY(y: number): number {
  return (y - VP_Y) / (NEAR_Y - VP_Y);
}

/** Track x at height y for a near-edge x. */
export function projectX(xNear: number, y: number): number {
  return 960 + (xNear - 960) * depthAtY(y);
}

export function laneCenterX(lane: number, y: number): number {
  return projectX(LANE_CENTERS_NEAR[lane] ?? 960, y);
}

/** Baseline y for a simulation depth (0 at spawn/far edge, 1 at the Action Line). */
export function baselineForDepth(depth: number): number {
  return FAR_Y + depth * (ACTION_Y - FAR_Y);
}

export const ART_SCALE: Record<ObstacleKind, number> = {
  crouch_gate: 1.08,
  low_barrier_1lane: 0.95,
  low_barrier_2lane: 0.95,
  split_gate_left_open: 1.0,
  split_gate_right_open: 1.0,
};

/** Near-edge x of the sprite anchor (bottom-centre) for an obstacle. */
export function anchorNearX(kind: ObstacleKind, blockedLanes: readonly LaneIndex[]): number {
  switch (kind) {
    case "low_barrier_1lane":
      return LANE_CENTERS_NEAR[blockedLanes[0] ?? 1]!;
    case "low_barrier_2lane": {
      const a = LANE_CENTERS_NEAR[blockedLanes[0] ?? 0]!;
      const b = LANE_CENTERS_NEAR[blockedLanes[1] ?? 1]!;
      return (a + b) / 2;
    }
    default:
      return 960;
  }
}

/** Fade in over the first 40 px of travel so obstacles never pop at the far edge. */
export function fadeInAlpha(baselineY: number): number {
  return Math.min(1, Math.max(0, (baselineY - 640) / 40));
}

/** Back-to-front: smaller baseline y (farther) first. Stable for equal depths. */
export function sortBackToFront<T extends { baselineY: number; id?: number }>(items: readonly T[]): T[] {
  return items
    .map((item, i) => ({ item, i }))
    .sort((a, b) => a.item.baselineY - b.item.baselineY || a.i - b.i)
    .map((x) => x.item);
}

export function formatClock(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
}
