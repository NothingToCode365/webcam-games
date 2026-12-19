import { TUNABLES } from "./tunables.ts";

export const FAR_Y = TUNABLES.track.farEdgeY; // 640
export const JUMP_LINE_Y = TUNABLES.jumpLine.y; // 950
export const NEAR_Y = TUNABLES.track.nearEdgeY; // 1080
export const LANE_CENTER_X = 960;

/**
 * Screen baseline y for a hurdle gapUnits ahead of the runner (positive = ahead).
 * The Designer projects linearly in screen y: gap 1 -> far edge (640), gap 0 -> Jump Line (950).
 * Past the Jump Line the same slope continues toward the near edge.
 */
export function yForGap(gapUnits: number): number {
  return JUMP_LINE_Y - gapUnits * (JUMP_LINE_Y - FAR_Y);
}

/** Perspective depth: grows toward the camera. */
export function depthForY(y: number): number {
  const vp = TUNABLES.track.vanishingPointY;
  return (y - vp) / (NEAR_Y - vp);
}

/** Sprite scale for a baseline y, relative to the Jump Line. Clamped so far hurdles stay visible. */
export function scaleForY(y: number): number {
  const s = depthForY(y) / depthForY(JUMP_LINE_Y);
  return Math.max(0.12, s);
}

/** 0..1 fade-in as a hurdle leaves the far edge. */
export function fadeInAlpha(y: number): number {
  if (y <= FAR_Y) return 0;
  return Math.min(1, (y - FAR_Y) / 45);
}

export interface DepthItem {
  baselineY: number;
}

/** Back-to-front: smaller baseline y (farther) first. Stable for equal y. */
export function sortBackToFront<T extends DepthItem>(items: readonly T[]): T[] {
  return items
    .map((v, i) => ({ v, i }))
    .sort((a, b) => a.v.baselineY - b.v.baselineY || a.i - b.i)
    .map((x) => x.v);
}

export function formatRaceTime(sec: number): string {
  return sec.toFixed(1) + "s";
}
