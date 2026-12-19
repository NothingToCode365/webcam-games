import { PoseIndex, type Landmark } from "../tracking/types.ts";
import { STEERING } from "./config.ts";

export interface Gestures {
  armsOut: boolean;
  handsUp: boolean;
  tracked: boolean;
}

function seen(lm: readonly Landmark[], i: number): Landmark | null {
  const p = lm[i];
  return p && p.visibility >= STEERING.minVisibility ? p : null;
}

/** Start/resume pose (arms out wide) and pause pose (both hands above the head). */
export function readGestures(lm: readonly Landmark[] | null): Gestures {
  if (!lm) return { armsOut: false, handsUp: false, tracked: false };
  const ls = seen(lm, PoseIndex.leftShoulder);
  const rs = seen(lm, PoseIndex.rightShoulder);
  if (!ls || !rs) return { armsOut: false, handsUp: false, tracked: false };
  const lw = seen(lm, PoseIndex.leftWrist) ?? seen(lm, PoseIndex.leftElbow);
  const rw = seen(lm, PoseIndex.rightWrist) ?? seen(lm, PoseIndex.rightElbow);
  if (!lw || !rw) return { armsOut: false, handsUp: false, tracked: false };

  const shoulderY = (ls.y + rs.y) / 2;
  const minX = Math.min(ls.x, rs.x);
  const maxX = Math.max(ls.x, rs.x);
  const width = Math.max(0.04, maxX - minX);
  const [leftW, rightW] = lw.x <= rw.x ? [lw, rw] : [rw, lw];
  const spread = leftW.x < minX - width * 0.35 && rightW.x > maxX + width * 0.35;
  const level = Math.abs(lw.y - shoulderY) < 0.14 && Math.abs(rw.y - shoulderY) < 0.14;
  const armsOut = spread && level;

  const nose = seen(lm, PoseIndex.nose);
  const headY = nose ? nose.y : shoulderY - 0.15;
  const handsUp = lw.y < headY && rw.y < headY;
  return { armsOut, handsUp, tracked: true };
}
