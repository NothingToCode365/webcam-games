import { PROJECTION as P, SPAWN } from "./config.ts";

export interface Projected {
  x: number;
  y: number;
  /** 1 / z */
  scale: number;
}

/** Depth z of something `aheadMetres` in front of the rider. */
export function depthOf(aheadMetres: number): number {
  return P.riderZ + aheadMetres * SPAWN.depthPerMetre;
}

/** Style guide section 4. cameraLaneX shifts the world as the camera follows the rider. */
export function project(laneX: number, z: number, cameraLaneX: number): Projected {
  return {
    x: P.frameWidth / 2 + (laneX - cameraLaneX) * (P.chuteHalfWidthPx / z),
    y: P.horizonY + P.focal / z,
    scale: 1 / z,
  };
}

/** Fog amount 0..0.7 toward the sky-bottom colour. */
export function fogAt(z: number): number {
  return Math.min(0.7, Math.max(0, (z - 1) / 26));
}
