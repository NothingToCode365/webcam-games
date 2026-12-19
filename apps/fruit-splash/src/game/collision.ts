import type { SliceSegment, StagePoint } from "../tracking/types.ts";
import { TUNABLES } from "./tunables.ts";

export interface Circle {
  x: number;
  y: number;
  radius: number;
}

export interface SliceHit {
  hit: boolean;
  /** Slice direction in radians, atan2(dy, dx), screen coordinates (y down). */
  angleRad: number;
  /** Closest point on the segment to the circle centre, for splash placement. */
  closest: StagePoint;
  /** Distance from the circle centre to the segment. */
  distance: number;
}

export interface HitPadding {
  fruitPaddingPx: number;
  handRadiusPx: number;
}

export const DEFAULT_PADDING: HitPadding = {
  fruitPaddingPx: TUNABLES.hand_tracking.fruit_hitbox_padding_px,
  handRadiusPx: TUNABLES.hand_tracking.hitbox_radius_px,
};

/** entityRadius + fruit_hitbox_padding_px (26) + hitbox_radius_px (78) by default. */
export function effectiveHitRadius(entityRadius: number, padding: HitPadding = DEFAULT_PADDING): number {
  return entityRadius + padding.fruitPaddingPx + padding.handRadiusPx;
}

export function sliceAngle(prev: StagePoint, curr: StagePoint): number {
  return Math.atan2(curr.y - prev.y, curr.x - prev.x);
}

/** Closest point on segment ab to p. */
export function closestPointOnSegment(a: StagePoint, b: StagePoint, p: StagePoint): StagePoint {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return { x: a.x, y: a.y };
  const t = Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return { x: a.x + dx * t, y: a.y + dy * t };
}

/**
 * Swept segment-vs-circle test. A fast swipe whose endpoints are both outside
 * the circle still hits if the segment between them passes through it.
 */
export function segmentHitsCircle(
  segment: Pick<SliceSegment, "prev" | "curr">,
  circle: Circle,
  padding: HitPadding = DEFAULT_PADDING,
): SliceHit {
  const r = effectiveHitRadius(circle.radius, padding);
  const closest = closestPointOnSegment(segment.prev, segment.curr, circle);
  const distance = Math.hypot(closest.x - circle.x, closest.y - circle.y);
  return {
    hit: distance <= r,
    angleRad: sliceAngle(segment.prev, segment.curr),
    closest,
    distance,
  };
}
