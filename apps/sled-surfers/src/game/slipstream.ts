import { TUNABLES } from "./tunables.ts";

const S = TUNABLES.speed_feel.slipstream;

/** Slipstream intensity driven by acceleration, flares and a top-speed residual. */
export class Slipstream {
  slip = 0;
  private prevMph: number | null = null;
  private accel = 0;
  private flareValue = 0;
  private flareMs = 0;
  private level = 0;

  flare(strength: number): void {
    this.flareValue = Math.max(this.flareValue, strength);
    this.flareMs = S.flare_hold_ms;
  }

  update(mph: number, dtMs: number, speed01: number): void {
    const dt = Math.max(1e-3, dtMs / 1000);
    if (this.prevMph !== null) {
      const a = (mph - this.prevMph) / dt;
      const k = 1 - Math.exp(-dt / 0.12);
      this.accel += (a - this.accel) * k;
    }
    this.prevMph = mph;
    const accel01 = Math.min(1, Math.max(0, this.accel / S.accel_ref_mph_per_s));
    this.flareMs -= dtMs;
    if (this.flareMs <= 0) this.flareValue = 0;
    const residual = speed01 <= 0.7 ? 0 : 0.18 * ((speed01 - 0.7) / 0.3);
    const target = Math.max(accel01, this.flareMs > 0 ? this.flareValue : 0, residual);
    if (target >= this.level) this.level = target;
    else this.level = Math.max(target, this.level - dtMs / S.fade_ms_when_steady);
    this.slip = Math.min(1, this.level);
  }
}
