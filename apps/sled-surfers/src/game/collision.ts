import { LIVES_RULES, PROJECTION, RIDER, SPAWN } from "./config.ts";
import type { EntityKind } from "./spawn.ts";

/**
 * Hitboxes from the Designer's manifest, in sprite pixels, relative to the
 * sprite pivot (bottom centre for billboards, centre for pickups).
 * widthPx = x1 - x0. They are converted to lane units with the same
 * world scale the renderer uses (world_scale = 1), so lane half-width =
 * px / 2 / chuteHalfWidthPx.
 */
export const HITBOXES: Record<EntityKind, { widthPx: number; depthMetres: number }> = {
  pine: { widthPx: 230 - 70, depthMetres: 1.0 },
  lamp_post: { widthPx: 108 - 52, depthMetres: 0.8 },
  snowplow: { widthPx: 500 - 20, depthMetres: 2.0 },
  ice_wall: { widthPx: 420 - 20, depthMetres: 1.0 },
  ramp: { widthPx: 400 - 40, depthMetres: 1.0 },
  coin: { widthPx: 112 - 16, depthMetres: 1.0 },
  gem: { widthPx: 108 - 12, depthMetres: 1.0 },
  ice_tower: { widthPx: 0, depthMetres: 0 },
  cabin: { widthPx: 0, depthMetres: 0 },
  road_pine: { widthPx: 0, depthMetres: 0 },
  // Speed pad footprint 0.62 lane wide: 0.62 * 600 px.
  speed_pad: { widthPx: 372, depthMetres: 1.1 },
  heart: { widthPx: 96, depthMetres: 1.0 },
};

export interface Collidable {
  kind: EntityKind;
  laneX: number;
  /** Position along the run, metres. */
  s: number;
}

export function halfWidthLane(kind: EntityKind): number {
  return HITBOXES[kind].widthPx / 2 / PROJECTION.chuteHalfWidthPx;
}

const PICKUP_REACH = 0.08;

/**
 * Lateral overlap of the rider tube with the object's hitbox, while the rider
 * is within the object's depth range. `pickup` widens the reach for coins and gems.
 */
export function hitsRider(obj: Collidable, riderLaneX: number, riderS: number, pickup: boolean): boolean {
  const box = HITBOXES[obj.kind];
  if (box.widthPx === 0) return false;
  if (Math.abs(obj.s - riderS) > box.depthMetres) return false;
  const reach = RIDER.halfWidthLane + halfWidthLane(obj.kind) + (pickup ? PICKUP_REACH : 0);
  return Math.abs(obj.laneX - riderLaneX) <= reach;
}

export function aheadToZ(ahead: number): number {
  return PROJECTION.riderZ + ahead * SPAWN.depthPerMetre;
}

export type BonkKindOf = "pine" | "lamp_post" | "snowplow" | "ice_wall";

/** Direct hit: the rider's centre line is inside the obstacle's hitbox width (times the config fraction). */
export function isDirectHit(obj: Collidable, riderLaneX: number): boolean {
  return Math.abs(obj.laneX - riderLaneX) <= halfWidthLane(obj.kind) * LIVES_RULES.directHitHalfWidthFraction;
}
