import type { Landmark } from "./types.ts";

/**
 * Flip x about the image center.
 *
 * MediaPipe reports the unmirrored camera image. The child faces the lens,
 * so their right hand is on the left of that image. Screen x is mirrored so
 * the right hand lands on screen-right. y and z stay put.
 */
export function mirrorX(x: number): number {
  return 1 - x;
}

export function mirrorLandmarks(landmarks: readonly Landmark[]): Landmark[] {
  return landmarks.map((landmark) => ({ ...landmark, x: mirrorX(landmark.x) }));
}
