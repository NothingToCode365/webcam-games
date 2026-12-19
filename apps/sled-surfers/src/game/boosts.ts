import { TUNABLES } from "./tunables.ts";

const M = TUNABLES.speed_model;
const R = M.boosts.ramp_landing;
const C = M.boosts.ramp_landing_clean;
const P = M.boosts.speed_pad;

interface Timed {
  mult: number;
  elapsed: number;
  hold: number;
  duration: number;
}

function value(t: Timed | null): number {
  if (!t) return 1;
  if (t.elapsed <= t.hold) return t.mult;
  if (t.elapsed >= t.duration) return 1;
  const k = (t.elapsed - t.hold) / (t.duration - t.hold);
  return t.mult + (1 - t.mult) * k;
}

/**
 * Unified boost model. Ramp landings multiply; pads add +25% per pad up to +50%.
 * Different sources multiply; the product is capped at boost_cap.
 */
export class Boosts {
  static readonly cap: number = M.boost_cap;
  private ramp: Timed | null = null;
  private padStacks = 0;
  private padTimer: Timed | null = null;

  landing(clean: boolean): void {
    const spec = clean ? C : R;
    this.ramp = { mult: spec.mult, elapsed: 0, hold: spec.hold_ms, duration: spec.duration_ms };
  }

  pad(): void {
    this.padStacks = Math.min(2, this.padStacks + 1);
    const mult = Math.min(P.stack_cap, 1 + P.add * this.padStacks);
    this.padTimer = { mult, elapsed: 0, hold: P.hold_ms, duration: P.duration_ms };
  }

  cancel(): void {
    this.ramp = null;
    this.padTimer = null;
    this.padStacks = 0;
  }

  update(dtMs: number): void {
    if (this.ramp) {
      this.ramp.elapsed += dtMs;
      if (this.ramp.elapsed >= this.ramp.duration) this.ramp = null;
    }
    if (this.padTimer) {
      this.padTimer.elapsed += dtMs;
      if (this.padTimer.elapsed >= this.padTimer.duration) {
        this.padTimer = null;
        this.padStacks = 0;
      }
    }
  }

  get multiplier(): number {
    const pad = this.padTimer ? value(this.padTimer) : 1;
    return Math.min(Boosts.cap, value(this.ramp) * pad);
  }

  get active(): boolean {
    return this.multiplier > 1.001;
  }
}
