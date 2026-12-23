import { TUNABLES } from "./tunables.ts";

const F = TUNABLES.speed_feel;

export function speedFeel01(mph: number): number {
  const { min_mph, max_mph } = F.speed01;
  return Math.min(1, Math.max(0, (mph - min_mph) / (max_mph - min_mph)));
}

/** Track scroll multiplier, 0.55 at speed01 0 to 1.60 at speed01 1. */
export function trackScrollFactor(speed01: number): number {
  return 0.55 + (1.6 - 0.55) * speed01;
}

/** Visual scroll offset for a layer; bg_far uses factor 0.18, roadside 1.0. */
export function parallaxOffset(distance: number, speed01: number, factor: number): number {
  return distance * trackScrollFactor(speed01) * factor;
}

/** Near-side blur length in px: 0 below 0.5, ~9 at 0.74, 26 at 1.0, +10 while boosting. */
export function edgeBlurPx(speed01: number, boosting: boolean): number {
  if (speed01 <= 0.5) return 0;
  const base = 26 * Math.pow((speed01 - 0.5) / 0.5, 1.6);
  return base + (boosting ? 10 * Math.min(1, (speed01 - 0.5) / 0.24) : 0);
}

/** Game-over brake: speed scale from 1 to 0 over brake_ms. */
export function brakeFactor(elapsedMs: number): number {
  return Math.max(0, 1 - elapsedMs / TUNABLES.lives.game_over.brake_ms);
}
