import { SPEED } from "./config.ts";
import { Boosts } from "./boosts.ts";
import { TUNABLES } from "./tunables.ts";

export type BonkKind = keyof typeof SPEED.bonkFactor;

export function cruiseAt(distanceMetres: number): number {
  return Math.min(SPEED.max, SPEED.cruise + distanceMetres * SPEED.rampPerMetre);
}

export class SpeedModel {
  speed: number = SPEED.cruise;
  readonly boosts = new Boosts();
  private shown = SPEED.cruise;
  airborne = false;
  private airElapsedMs = 0;

  bonk(kind: BonkKind): void {
    this.speed *= SPEED.bonkFactor[kind];
    this.boosts.cancel();
  }

  landing(clean: boolean): void {
    this.boosts.landing(clean);
  }

  pad(): void {
    this.boosts.pad();
  }

  get boosting(): boolean {
    return this.boosts.active;
  }

  /** dtSeconds is game time (already scaled for slow-motion). */
  update(dtSeconds: number, distanceMetres: number): void {
    const cruise = cruiseAt(distanceMetres);
    if (this.airborne) {
      // No drag in the air: hold the speed the rider launched with.
    } else if (this.speed < cruise) this.speed = Math.min(cruise, this.speed + SPEED.recovery * dtSeconds);
    else this.speed = cruise;
    this.boosts.update(dtSeconds * 1000);
    if (this.airborne) this.airElapsedMs += dtSeconds * 1000;
    else this.airElapsedMs = 0;
    const target = this.airborne ? this.speed * this.airFactor : this.targetSpeed;
    const ms = dtSeconds * 1000;
    const tau = (target > this.shown ? TUNABLES.speed_model.accel_ms : TUNABLES.speed_model.decel_ms) / 3;
    this.shown += (target - this.shown) * (1 - Math.exp(-ms / tau));
  }

  private get airFactor(): number {
    if (!this.airborne) return 1;
    return 1 + (TUNABLES.speed_model.air.gain - 1) * Math.min(1, this.airElapsedMs / SPEED.airMs);
  }

  private get targetSpeed(): number {
    return this.speed * this.boosts.multiplier * this.airFactor;
  }

  /** Speed actually travelled, including a ramp boost. */
  /** Speed actually travelled, including boosts, smoothed toward the target. */
  get travelSpeed(): number {
    return this.shown;
  }

  /** Un-smoothed target multiplier from boosts. */
  get boostMultiplier(): number {
    return this.boosts.multiplier;
  }

  get mph(): number {
    return this.travelSpeed * SPEED.mphPerUnit;
  }

  reset(): void {
    this.speed = SPEED.cruise;
    this.boosts.cancel();
  }
}
