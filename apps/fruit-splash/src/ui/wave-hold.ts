import tunables from "../../public-tunables/gameplay-tunables.json" with { type: "json" };

export const WAVE_HOLD_CONFIRM_MS: number = tunables.modes.arcade_60s.round_over.wave_hold_confirm_ms;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface HoverPoint {
  x: number;
  y: number;
  id: string;
}

export function rectContains(r: Rect, x: number, y: number): boolean {
  return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}

export interface WaveHoldOptions {
  confirmMs?: number;
  /** Progress drains this many times faster than it fills when the hand leaves. Default: instant reset. */
  enabled?: boolean;
}

/**
 * Hover-to-select controller. While any tracked hand (or the mouse pointer)
 * stays inside the rect, progress fills; it confirms once after confirmMs.
 * Leaving resets progress to 0. After confirming, the hand must leave before
 * it can confirm again.
 */
export class WaveHoldButton {
  readonly id: string;
  rect: Rect;
  progress = 0;
  enabled: boolean;
  private heldMs = 0;
  private latched = false;
  private readonly confirmMs: number;

  constructor(id: string, rect: Rect, opts: WaveHoldOptions = {}) {
    this.id = id;
    this.rect = rect;
    this.confirmMs = opts.confirmMs ?? WAVE_HOLD_CONFIRM_MS;
    this.enabled = opts.enabled ?? true;
  }

  get confirmDurationMs(): number {
    return this.confirmMs;
  }

  hovered(points: readonly HoverPoint[]): boolean {
    return points.some((p) => rectContains(this.rect, p.x, p.y));
  }

  /** Advances by dtMs. Returns true on the frame the hold completes. */
  update(dtMs: number, points: readonly HoverPoint[]): boolean {
    if (!this.enabled) {
      this.reset();
      return false;
    }
    if (!this.hovered(points)) {
      this.heldMs = 0;
      this.progress = 0;
      this.latched = false;
      return false;
    }
    if (this.latched) return false;
    this.heldMs += Math.max(0, dtMs);
    this.progress = Math.min(1, this.heldMs / this.confirmMs);
    if (this.heldMs >= this.confirmMs) {
      this.latched = true;
      return true;
    }
    return false;
  }

  reset(): void {
    this.heldMs = 0;
    this.progress = 0;
    this.latched = false;
  }
}
