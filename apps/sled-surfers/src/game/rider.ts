import { RIDER } from "./config.ts";

/** Moves the rider across the chute; steer in -1..1, dt in seconds. */
export function integrateLane(laneX: number, steer: number, dtSeconds: number): number {
  const next = laneX + steer * RIDER.lateralSpeed * dtSeconds;
  return Math.min(RIDER.maxLaneX, Math.max(RIDER.minLaneX, next));
}

/** Exponential approach of the camera to the rider, 120 ms lag. */
export function followCamera(cameraLaneX: number, riderLaneX: number, dtSeconds: number, lagSeconds: number): number {
  const alpha = 1 - Math.exp(-dtSeconds / lagSeconds);
  return cameraLaneX + alpha * (riderLaneX - cameraLaneX);
}
