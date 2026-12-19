import { TRACKING_DEFAULTS } from "./config.ts";
import type { StagePoint } from "./types.ts";

/** Time-based exponential moving average for one 2D point. */
export class PointSmoother {
  private value: StagePoint | null = null;
  private timeMs: number | null = null;
  private readonly tauMs: number;

  constructor(tauMs: number = TRACKING_DEFAULTS.smoothingTauMs) {
    this.tauMs = tauMs;
  }

  filter(p: StagePoint, tMs: number): StagePoint {
    if (this.value === null || this.timeMs === null || this.tauMs <= 0) {
      this.value = { ...p };
      this.timeMs = tMs;
      return { ...p };
    }
    const dt = Math.max(0, tMs - this.timeMs);
    this.timeMs = tMs;
    const a = 1 - Math.exp(-dt / this.tauMs);
    this.value = { x: a * p.x + (1 - a) * this.value.x, y: a * p.y + (1 - a) * this.value.y };
    return { ...this.value };
  }

  reset(): void {
    this.value = null;
    this.timeMs = null;
  }
}
