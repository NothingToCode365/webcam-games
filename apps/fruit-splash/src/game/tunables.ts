import raw from "../../public-tunables/gameplay-tunables.json" with { type: "json" };

export type ModeId = "toddler_endless" | "arcade_60s";
export type FruitKind = "watermelon" | "banana" | "strawberry" | "pineapple" | "orange" | "starfruit";
export type EntityKind = FruitKind | "boot";

export const REGULAR_FRUITS: readonly FruitKind[] = ["watermelon", "banana", "strawberry", "pineapple", "orange"];

interface RangeTuple extends Array<number> {}

export interface ModePhysics {
  gravity_px_s2: number;
  launch_vy_range_px_s: RangeTuple;
  launch_vx_range_px_s: RangeTuple;
  apex_hang_gravity_scale: number;
  apex_hang_vy_band_px_s: number;
  angular_velocity_deg_s: RangeTuple;
  fruit_scale: number;
  spawn_interval_ms: RangeTuple;
  wave_count_range: RangeTuple;
  max_simultaneous_fruits: number;
  late_round_ramp_last_15s_spawn_mult?: number;
}

export interface FruitSpec {
  points: number;
  splash: string;
  sfx: string;
  weight?: number;
}

export interface Tunables {
  stage: {
    design_width_px: number;
    design_height_px: number;
    safe_margin_x_px: number;
    safe_margin_y_px: number;
    playfield_spawn_x_px: number[];
    playfield_spawn_y_px: number;
  };
  hand_tracking: {
    max_hands: number;
    hitbox_radius_px: number;
    fruit_hitbox_padding_px: number;
  };
  physics: {
    toddler_endless: ModePhysics;
    arcade_60s: ModePhysics;
    sliced_halves: { split_impulse_vx_px_s: number; split_impulse_vy_px_s: number; spin_deg_s: number; fade_start_y_px: number };
  };
  fruits: Record<FruitKind, FruitSpec & Record<string, unknown>>;
  modes: {
    toddler_endless: { timer_enabled: boolean; hazards_enabled: boolean; lose_state_enabled: boolean };
    arcade_60s: {
      duration_s: number;
      combo: { window_ms: number; min_fruits: number; bonus_per_fruit: number; callouts: Record<string, string> };
      hazard_stinky_boot: {
        enabled: boolean;
        never_ends_run: boolean;
        score_penalty: number;
        min_score_floor: number;
        spawn_chance_per_wave: number;
        max_per_wave: number;
        grace_period_start_s: number;
        hit_wobble_ms: number;
        hit_callout: string;
      };
    };
  };
}

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isRange = (v: unknown): boolean => Array.isArray(v) && v.length === 2 && isNum(v[0]) && isNum(v[1]) && v[0] <= v[1];

/** Throws with every problem found, so a bad Designer file fails loudly in tests/build. */
export function validateTunables(t: unknown): Tunables {
  const errors: string[] = [];
  const o = t as Tunables;
  const need = (cond: boolean, what: string): void => { if (!cond) errors.push(what); };
  need(!!o && typeof o === "object", "tunables must be an object");
  if (errors.length) throw new Error(errors.join("; "));
  need(o.stage?.design_width_px === 1920 && o.stage?.design_height_px === 1080, "stage must be 1920x1080");
  need(isNum(o.stage?.safe_margin_x_px), "stage.safe_margin_x_px");
  need(isRange(o.stage?.playfield_spawn_x_px), "stage.playfield_spawn_x_px");
  need(isNum(o.stage?.playfield_spawn_y_px), "stage.playfield_spawn_y_px");
  need(isNum(o.hand_tracking?.hitbox_radius_px), "hand_tracking.hitbox_radius_px");
  need(isNum(o.hand_tracking?.fruit_hitbox_padding_px), "hand_tracking.fruit_hitbox_padding_px");
  for (const m of ["toddler_endless", "arcade_60s"] as const) {
    const p = o.physics?.[m];
    need(!!p, `physics.${m}`);
    if (!p) continue;
    need(isNum(p.gravity_px_s2) && p.gravity_px_s2 > 0, `physics.${m}.gravity_px_s2`);
    need(isRange(p.launch_vy_range_px_s), `physics.${m}.launch_vy_range_px_s`);
    need(isRange(p.launch_vx_range_px_s), `physics.${m}.launch_vx_range_px_s`);
    need(isNum(p.apex_hang_gravity_scale) && p.apex_hang_gravity_scale > 0 && p.apex_hang_gravity_scale <= 1, `physics.${m}.apex_hang_gravity_scale`);
    need(isNum(p.apex_hang_vy_band_px_s) && p.apex_hang_vy_band_px_s >= 0, `physics.${m}.apex_hang_vy_band_px_s`);
    need(isRange(p.angular_velocity_deg_s), `physics.${m}.angular_velocity_deg_s`);
    need(isNum(p.fruit_scale) && p.fruit_scale > 0, `physics.${m}.fruit_scale`);
    need(isRange(p.spawn_interval_ms), `physics.${m}.spawn_interval_ms`);
    need(isRange(p.wave_count_range), `physics.${m}.wave_count_range`);
    need(Number.isInteger(p.max_simultaneous_fruits) && p.max_simultaneous_fruits > 0, `physics.${m}.max_simultaneous_fruits`);
  }
  const h = o.physics?.sliced_halves;
  need(!!h && isNum(h.split_impulse_vx_px_s) && isNum(h.split_impulse_vy_px_s) && isNum(h.spin_deg_s) && isNum(h.fade_start_y_px), "physics.sliced_halves");
  for (const k of [...REGULAR_FRUITS, "starfruit"] as const) {
    const fr = o.fruits?.[k];
    need(!!fr && isNum(fr.points), `fruits.${k}.points`);
  }
  for (const k of REGULAR_FRUITS) need(isNum(o.fruits?.[k]?.weight) && (o.fruits[k].weight ?? 0) > 0, `fruits.${k}.weight`);
  const sf = o.fruits?.starfruit as Record<string, unknown> | undefined;
  for (const key of ["trigger_every_n_slices_toddler", "trigger_chance_arcade", "shower_duration_ms", "shower_spawn_interval_ms"]) {
    need(!!sf && isNum(sf[key]), `fruits.starfruit.${key}`);
  }
  need(isNum(o.modes?.arcade_60s?.duration_s), "modes.arcade_60s.duration_s");
  const c = o.modes?.arcade_60s?.combo;
  need(!!c && isNum(c.window_ms) && isNum(c.min_fruits) && isNum(c.bonus_per_fruit), "modes.arcade_60s.combo");
  const b = o.modes?.arcade_60s?.hazard_stinky_boot;
  need(!!b && isNum(b.score_penalty) && isNum(b.spawn_chance_per_wave) && isNum(b.grace_period_start_s) && isNum(b.min_score_floor), "modes.arcade_60s.hazard_stinky_boot");
  if (errors.length) throw new Error(`Invalid gameplay tunables: ${errors.join(", ")}`);
  return o;
}

export const TUNABLES: Tunables = validateTunables(raw);

export interface StarfruitRules {
  points: number;
  triggerEveryNSlicesToddler: number;
  triggerChanceArcade: number;
  showerDurationMs: number;
  showerSpawnIntervalMs: number;
  showerHazardsSuppressed: boolean;
}

export function starfruitRules(t: Tunables = TUNABLES): StarfruitRules {
  const s = t.fruits.starfruit as Record<string, unknown>;
  return {
    points: t.fruits.starfruit.points,
    triggerEveryNSlicesToddler: s.trigger_every_n_slices_toddler as number,
    triggerChanceArcade: s.trigger_chance_arcade as number,
    showerDurationMs: s.shower_duration_ms as number,
    showerSpawnIntervalMs: s.shower_spawn_interval_ms as number,
    showerHazardsSuppressed: s.shower_hazards_suppressed !== false,
  };
}

/**
 * Base hit radius per entity, in sprite pixels before fruit_scale.
 * Derived from the manifest's 280x280 sprites and their opaque bounds
 * (half the larger opaque dimension, capped at 125). The Designer file
 * defines no radii, so these are engineering values and can be overridden.
 */
export const BASE_RADIUS_PX: Record<EntityKind, number> = {
  watermelon: 112,
  banana: 98,
  strawberry: 108,
  pineapple: 125,
  orange: 108,
  starfruit: 122,
  boot: 123,
};

export function entityRadius(kind: EntityKind, mode: ModeId, t: Tunables = TUNABLES): number {
  return BASE_RADIUS_PX[kind] * t.physics[mode].fruit_scale;
}
