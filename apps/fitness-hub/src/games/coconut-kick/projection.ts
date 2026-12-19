import type { BallState } from "./sim.ts";

/** Flight scale from Designer's choreography: 1.0 at the action line -> 0.72 at the target field. */
export function flightScale(depth: number): number {
  const d = Math.max(0, Math.min(1, depth));
  return 1 - 0.28 * d;
}

/** Format seconds as m:ss for the countdown timer pill. */
export function formatCountdown(sec: number): string {
  const s = Math.max(0, Math.ceil(sec - 1e-6));
  const m = Math.floor(s / 60);
  return m + ":" + String(s % 60).padStart(2, "0");
}

/** Sprite scale for a ball, combining difficulty ball scale and flight perspective. */
export function ballDisplayScale(b: Pick<BallState, "phase" | "scale" | "depth">, ballScale: number): number {
  return b.phase === "kicked_in_flight" ? ballScale * flightScale(b.depth) : ballScale;
}

/** Shadow scale under an idle bouncing ball: smaller as the ball rises. */
export function shadowScale(ballY: number, floorY: number, maxBouncePx: number): number {
  const rise = Math.max(0, Math.min(1, (floorY - ballY) / Math.max(1, maxBouncePx)));
  return 1 - 0.35 * rise;
}

/** Combo badge text for a streak, from Designer's thresholds. */
export function streakBadge(streak: number, thresholds: readonly { streak: number; badgeText: string }[]): string {
  let text = "";
  for (const t of thresholds) if (streak >= t.streak) text = t.badgeText;
  return text;
}
