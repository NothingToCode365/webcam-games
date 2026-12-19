import { DESIGN_HEIGHT, DESIGN_WIDTH } from "../layout.ts";
import type { Landmark, StagePoint } from "./types.ts";

/**
 * Flip x about the image centre. MediaPipe reports the unmirrored camera
 * image, so without this the player's right hand would land on screen-left.
 */
export function mirrorX(x: number): number {
  return 1 - x;
}

export function mirrorLandmarks(landmarks: readonly Landmark[]): Landmark[] {
  return landmarks.map((l) => ({ ...l, x: mirrorX(l.x) }));
}

/** Mirrored normalized landmark -> 1920x1080 stage pixels. */
export function toStage(l: Landmark): StagePoint {
  return { x: mirrorX(l.x) * DESIGN_WIDTH, y: l.y * DESIGN_HEIGHT };
}

/** Raw (unmirrored) normalized landmark -> stage pixels. */
export function rawToStage(l: Landmark): StagePoint {
  return { x: l.x * DESIGN_WIDTH, y: l.y * DESIGN_HEIGHT };
}
