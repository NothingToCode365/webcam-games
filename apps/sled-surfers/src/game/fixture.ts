import { POSE_LANDMARK_COUNT, type Landmark } from "../tracking/types.ts";

/**
 * Scripted mirrored skeleton for `?pose=fixture`. Timeline (loops every 12 s):
 * 0-2 s arms out level (starts the run), 2-6 s tilt right ~22°, 6-9 s tilt left ~22°,
 * 9-10.5 s level, 10.5-12 s hands above head.
 */
export function fixturePoseAt(timeMs: number): Landmark[] {
  const t = (timeMs % 12000) / 1000;
  let deg = 0;
  let handsUp = false;
  if (t < 2) deg = 0;
  else if (t < 6) deg = 22 * Math.min(1, (t - 2) / 0.8);
  else if (t < 9) deg = -22 * Math.min(1, (t - 6) / 0.8);
  else if (t < 10.5) deg = 0;
  else handsUp = true;

  const lm: Landmark[] = Array.from({ length: POSE_LANDMARK_COUNT }, () => ({ x: 0.5, y: 0.6, z: 0, visibility: 1 }));
  const set = (i: number, x: number, y: number): void => {
    lm[i] = { x, y, z: 0, visibility: 1 };
  };
  set(0, 0.5, 0.25);
  set(11, 0.42, 0.4);
  set(12, 0.58, 0.4);
  set(23, 0.45, 0.7);
  set(24, 0.55, 0.7);
  if (handsUp) {
    set(13, 0.38, 0.28);
    set(14, 0.62, 0.28);
    set(15, 0.4, 0.12);
    set(16, 0.6, 0.12);
    return lm;
  }
  const aspect = 16 / 9;
  const dx = 0.22;
  const dy = dx * aspect * Math.tan((deg * Math.PI) / 180);
  set(15, 0.5 - dx, 0.4 - dy);
  set(16, 0.5 + dx, 0.4 + dy);
  set(13, 0.5 - dx * 0.55, 0.4 - dy * 0.55);
  set(14, 0.5 + dx * 0.55, 0.4 + dy * 0.55);
  return lm;
}
