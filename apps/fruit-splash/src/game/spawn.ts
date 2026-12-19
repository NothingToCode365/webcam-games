import type { Rng } from "./rng.ts";
import {
  REGULAR_FRUITS,
  TUNABLES,
  starfruitRules,
  type FruitKind,
  type ModeId,
  type ModePhysics,
  type Tunables,
} from "./tunables.ts";

export interface LaunchPlan {
  kind: FruitKind | "boot";
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** radians per second */
  spin: number;
}

const DEG = Math.PI / 180;
/** Spawn band at each end of playfield_spawn_x_px where launches are angled inward. */
export const EDGE_BAND_PX = 300;

export function modePhysics(mode: ModeId, t: Tunables = TUNABLES): ModePhysics {
  return t.physics[mode];
}

export function fruitWeights(t: Tunables = TUNABLES): Record<string, number> {
  const w: Record<string, number> = {};
  for (const k of REGULAR_FRUITS) w[k] = t.fruits[k].weight ?? 0;
  return w;
}

export function pickFruit(rng: Rng, t: Tunables = TUNABLES): FruitKind {
  return rng.weighted(fruitWeights(t) as Record<FruitKind, number>);
}

/**
 * Horizontal launch speed. Inside EDGE_BAND_PX of either spawn edge the
 * velocity is pushed inward in proportion to closeness to the edge, so arcs
 * stay inside the safe margins.
 */
export function launchVx(rng: Rng, x: number, mode: ModeId, t: Tunables = TUNABLES): number {
  const p = modePhysics(mode, t);
  const [lo, hi] = t.stage.playfield_spawn_x_px as [number, number];
  const [vmin, vmax] = p.launch_vx_range_px_s as [number, number];
  const maxSpeed = Math.max(Math.abs(vmin), Math.abs(vmax));
  let vx = rng.range(vmin, vmax);
  if (x < lo + EDGE_BAND_PX) {
    const k = Math.min(1, (lo + EDGE_BAND_PX - x) / EDGE_BAND_PX);
    vx = Math.max(vx, k * maxSpeed * 1.5);
  }
  if (x > hi - EDGE_BAND_PX) {
    const k = Math.min(1, (x - (hi - EDGE_BAND_PX)) / EDGE_BAND_PX);
    vx = Math.min(vx, -k * maxSpeed * 1.5);
  }
  return vx;
}

/** Conservative estimate of time from launch until the fruit falls back to spawn height. */
export function flightTimeS(vy: number, mode: ModeId, t: Tunables = TUNABLES): number {
  const p = modePhysics(mode, t);
  // Assumes hang-scaled gravity for the whole flight, an upper bound on air time.
  return (2 * Math.abs(vy)) / (p.gravity_px_s2 * p.apex_hang_gravity_scale);
}

export function planLaunch(rng: Rng, kind: FruitKind | "boot", mode: ModeId, t: Tunables = TUNABLES): LaunchPlan {
  const p = modePhysics(mode, t);
  const [lo, hi] = t.stage.playfield_spawn_x_px as [number, number];
  const x = rng.range(lo, hi);
  const vy = rng.range(p.launch_vy_range_px_s[0]!, p.launch_vy_range_px_s[1]!);
  let vx = launchVx(rng, x, mode, t);
  // Keep the fruit centre inside the safe margins for the whole flight.
  const flight = flightTimeS(vy, mode, t);
  const margin = t.stage.safe_margin_x_px;
  vx = Math.min(vx, Math.max(0, (t.stage.design_width_px - margin - x) / flight));
  vx = Math.max(vx, -Math.max(0, (x - margin) / flight));
  return {
    kind,
    x,
    y: t.stage.playfield_spawn_y_px,
    vx,
    vy,
    spin: rng.range(p.angular_velocity_deg_s[0]!, p.angular_velocity_deg_s[1]!) * DEG,
  };
}

export interface WaveContext {
  mode: ModeId;
  /** Seconds since the round started. */
  elapsedS: number;
  showerActive: boolean;
  /** A starfruit is already airborne. */
  starfruitAirborne: boolean;
  /** Toddler: the guaranteed starfruit is due. */
  toddlerStarfruitDue: boolean;
}

export interface Wave {
  kinds: (FruitKind | "boot")[];
  toddlerStarfruitUsed: boolean;
}

/** Plans one wave's contents. slots = how many more entities may be airborne. */
export function planWave(rng: Rng, ctx: WaveContext, slots: number, t: Tunables = TUNABLES): Wave {
  const p = modePhysics(ctx.mode, t);
  const sf = starfruitRules(t);
  const count = Math.max(0, Math.min(slots, rng.int(p.wave_count_range[0]!, p.wave_count_range[1]!)));
  const kinds: (FruitKind | "boot")[] = [];
  let toddlerStarfruitUsed = false;

  if (count > 0 && !ctx.starfruitAirborne && !ctx.showerActive) {
    if (ctx.mode === "toddler_endless" && ctx.toddlerStarfruitDue) {
      kinds.push("starfruit");
      toddlerStarfruitUsed = true;
    } else if (ctx.mode === "arcade_60s" && rng.chance(sf.triggerChanceArcade)) {
      kinds.push("starfruit");
    }
  }

  const boot = t.modes.arcade_60s.hazard_stinky_boot;
  const bootAllowed =
    ctx.mode === "arcade_60s" &&
    boot.enabled &&
    ctx.elapsedS >= boot.grace_period_start_s &&
    !(ctx.showerActive && sf.showerHazardsSuppressed);
  if (bootAllowed && kinds.length < count && rng.chance(boot.spawn_chance_per_wave)) {
    for (let i = 0; i < boot.max_per_wave && kinds.length < count; i++) kinds.push("boot");
  }

  while (kinds.length < count) kinds.push(pickFruit(rng, t));
  return { kinds, toddlerStarfruitUsed };
}

/** Delay until the next wave. Arcade's last 15 s multiplies the interval by 0.78. */
export function nextWaveDelayMs(rng: Rng, mode: ModeId, remainingS: number, t: Tunables = TUNABLES): number {
  const p = modePhysics(mode, t);
  let d = rng.range(p.spawn_interval_ms[0]!, p.spawn_interval_ms[1]!);
  if (mode === "arcade_60s" && p.late_round_ramp_last_15s_spawn_mult && remainingS <= 15) {
    d *= p.late_round_ramp_last_15s_spawn_mult;
  }
  return d;
}
