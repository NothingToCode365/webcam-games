import type { TrailPoint } from "./types.ts";

/** Rolling buffer of recent hand positions, oldest first. */
export class TrailBuffer {
  private points: TrailPoint[] = [];
  readonly lifetimeMs: number;

  constructor(lifetimeMs: number) {
    this.lifetimeMs = lifetimeMs;
  }

  push(p: TrailPoint): void {
    this.points.push({ ...p });
  }

  /** Drops points older than lifetimeMs relative to nowMs. A point exactly lifetimeMs old is dropped. */
  expire(nowMs: number): void {
    this.points = this.points.filter((p) => nowMs - p.t < this.lifetimeMs);
  }

  clear(): void {
    this.points = [];
  }

  snapshot(): TrailPoint[] {
    return this.points.map((p) => ({ ...p }));
  }
}

/**
 * Tapered trail outline for drawing: width grows from 0 at the oldest point
 * to maxWidth at the newest. Returns left and right edge points.
 */
export function taperedOutline(points: readonly TrailPoint[], maxWidth: number): { left: { x: number; y: number }[]; right: { x: number; y: number }[] } {
  const left: { x: number; y: number }[] = [];
  const right: { x: number; y: number }[] = [];
  const n = points.length;
  if (n < 2) return { left, right };
  for (let i = 0; i < n; i++) {
    const p = points[i]!;
    const a = points[Math.max(0, i - 1)]!;
    const b = points[Math.min(n - 1, i + 1)]!;
    let dx = b.x - a.x;
    let dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    dx /= len;
    dy /= len;
    const w = (maxWidth * (i / (n - 1))) / 2;
    left.push({ x: p.x - dy * w, y: p.y + dx * w });
    right.push({ x: p.x + dy * w, y: p.y - dx * w });
  }
  return { left, right };
}
