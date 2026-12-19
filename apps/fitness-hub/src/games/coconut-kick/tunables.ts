import raw from "./tunables.json" with { type: "json" };

export type Difficulty = "toddler_easy" | "family_standard";
export const DIFFICULTIES: readonly Difficulty[] = ["toddler_easy", "family_standard"];

export type TargetType = "standard" | "moving" | "gold_bonus";

export interface KickDifficultyTunables {
  label: string;
  maxActiveBalls: number;
  ballScale: number;
  kickHitboxRadiusPx: number;
  bodyPartsEnabled: readonly string[];
  minKickSpeedPxS: number;
  aimAssistConeDeg: number;
  aimAssistStrength: number;
  targetScale: Record<TargetType, number>;
  movingTargetSpeedPxS: number;
  targetRespawnDelayS: number;
  maxSimultaneousTargets: number;
}

export interface TargetTunables {
  asset: string;
  baseRadiusPx: number;
  points: number;
  spawnYRangePx?: readonly [number, number];
  patrolXRangePx?: readonly [number, number];
  spawnPosPx?: readonly [number, number];
  bobAmplitudePx: number;
  bobPeriodS?: number;
  hoverXAmplitudePx?: number;
  hoverYAmplitudePx?: number;
  hoverPeriodS?: number;
  finaleOnly?: boolean;
}

export interface CoconutKickTunables {
  designFrame: readonly [number, number];
  targetAirspace: { xMin: number; xMax: number; yMin: number; yMax: number };
  kickZone: { yMin: number; yMax: number; centerX: number; centerY: number; activeKickXBounds: readonly [number, number] };
  playerCounts: readonly number[];
  roundDurationS: number;
  bonusFinaleStartRemainingS: number;
  difficulties: Record<Difficulty, KickDifficultyTunables>;
  ball: {
    gravityPxS2: number;
    floorBounceYPx: number;
    bounceRestitution: number;
    idleBounceApexYPx: number;
    maxBounceHeightPx: number;
    kickLaunchSpeedPxS: { min: number; max: number };
    flightTimeToTargetS: { min: number; max: number };
    goldenBallSpawnChance: number;
    goldenBallGuaranteedInFinale: boolean;
    goldenBallMultiplier: number;
  };
  targets: Record<TargetType, TargetTunables>;
  scoring: {
    standardTargetPts: number;
    movingTargetPts: number;
    goldBonusTargetPts: number;
    goldenBallMultiplier: number;
    comboWindowS: number;
    comboThresholds: readonly { streak: number; multiplier: number; badgeText: string }[];
  };
  fitPoints: {
    baseCompletionFp: number;
    scoreDivisor: number;
    perKickFp: number;
    bonusTargetClearFp: number;
  };
}

/* eslint-disable @typescript-eslint/no-explicit-any */
const j = raw as any;

function diff(d: Difficulty): KickDifficultyTunables {
  const c = j.difficulty_presets[d];
  return {
    label: c.label,
    maxActiveBalls: c.max_active_balls,
    ballScale: c.ball_scale,
    kickHitboxRadiusPx: c.kick_hitbox_radius_px,
    bodyPartsEnabled: [...c.body_parts_enabled],
    minKickSpeedPxS: c.min_kick_speed_px_s,
    aimAssistConeDeg: c.aim_assist_cone_deg,
    aimAssistStrength: c.aim_assist_strength,
    targetScale: { standard: c.target_scale.standard, moving: c.target_scale.moving, gold_bonus: c.target_scale.gold },
    movingTargetSpeedPxS: c.moving_target_speed_px_s,
    targetRespawnDelayS: c.target_respawn_delay_s,
    maxSimultaneousTargets: c.max_simultaneous_targets,
  };
}

const air = j.vertical_zones_px.target_airspace;
const kz = j.vertical_zones_px.kick_zone_floor_arc;
const bp = j.ball_physics;
const tg = j.targets;
const sc = j.scoring;
const fp = sc.fit_points_formula;

export const TUNABLES: CoconutKickTunables = {
  designFrame: [j.design_frame[0], j.design_frame[1]],
  targetAirspace: { xMin: air.x_min, xMax: air.x_max, yMin: air.y_min, yMax: air.y_max },
  kickZone: { yMin: kz.y_min, yMax: kz.y_max, centerX: kz.ellipse_center_px[0], centerY: kz.ellipse_center_px[1], activeKickXBounds: [kz.active_kick_x_bounds_px[0], kz.active_kick_x_bounds_px[1]] },
  playerCounts: [...j.modes.player_counts],
  roundDurationS: j.modes.round_duration_s,
  bonusFinaleStartRemainingS: j.modes.bonus_finale_start_remaining_s,
  difficulties: { toddler_easy: diff("toddler_easy"), family_standard: diff("family_standard") },
  ball: {
    gravityPxS2: bp.gravity_px_s2,
    floorBounceYPx: bp.floor_bounce_y_px,
    bounceRestitution: bp.bounce_restitution,
    idleBounceApexYPx: bp.idle_bounce_apex_y_px,
    maxBounceHeightPx: bp.max_bounce_height_px,
    kickLaunchSpeedPxS: { min: bp.kick_launch_speed_px_s.min, max: bp.kick_launch_speed_px_s.max },
    flightTimeToTargetS: { min: bp.flight_time_to_target_s.min, max: bp.flight_time_to_target_s.max },
    goldenBallSpawnChance: bp.golden_ball_spawn_chance,
    goldenBallGuaranteedInFinale: bp.golden_ball_guaranteed_in_finale,
    goldenBallMultiplier: bp.golden_ball_multiplier,
  },
  targets: {
    standard: {
      asset: tg.standard.asset,
      baseRadiusPx: tg.standard.base_radius_px,
      points: tg.standard.points,
      spawnYRangePx: [tg.standard.spawn_y_range_px[0], tg.standard.spawn_y_range_px[1]],
      bobAmplitudePx: tg.standard.bob_amplitude_px,
      bobPeriodS: tg.standard.bob_period_s,
    },
    moving: {
      asset: tg.moving.asset,
      baseRadiusPx: tg.moving.base_radius_px,
      points: tg.moving.points,
      spawnYRangePx: [tg.moving.spawn_y_range_px[0], tg.moving.spawn_y_range_px[1]],
      patrolXRangePx: [tg.moving.patrol_x_range_px[0], tg.moving.patrol_x_range_px[1]],
      bobAmplitudePx: tg.moving.bob_amplitude_px,
      bobPeriodS: tg.moving.bob_period_s,
    },
    gold_bonus: {
      asset: tg.gold_bonus.asset,
      baseRadiusPx: tg.gold_bonus.base_radius_px,
      points: tg.gold_bonus.points,
      spawnPosPx: [tg.gold_bonus.spawn_pos_px[0], tg.gold_bonus.spawn_pos_px[1]],
      bobAmplitudePx: tg.gold_bonus.hover_y_amplitude_px,
      hoverXAmplitudePx: tg.gold_bonus.hover_x_amplitude_px,
      hoverYAmplitudePx: tg.gold_bonus.hover_y_amplitude_px,
      hoverPeriodS: tg.gold_bonus.hover_period_s,
      finaleOnly: tg.gold_bonus.finale_only,
    },
  },
  scoring: {
    standardTargetPts: sc.standard_target_pts,
    movingTargetPts: sc.moving_target_pts,
    goldBonusTargetPts: sc.gold_bonus_target_pts,
    goldenBallMultiplier: sc.golden_ball_multiplier,
    comboWindowS: sc.combo_window_s,
    comboThresholds: sc.combo_thresholds.map((c: any) => ({ streak: c.streak, multiplier: c.multiplier, badgeText: c.badge_text })),
  },
  fitPoints: {
    baseCompletionFp: fp.base_completion_fp,
    scoreDivisor: fp.score_divisor,
    perKickFp: fp.per_kick_fp,
    bonusTargetClearFp: fp.bonus_target_clear_fp,
  },
};

/**
 * Engineering defaults (not in Designer's tunables):
 * - aimAssistConeDeg is treated as the half-angle of the assist cone around the kicked direction.
 * - A kick with aimDir a (-1..1) leaves at a horizontal angle of a * maxKickAngleDeg from straight up-field.
 * - Aim assist moves the kick angle toward the target by aimAssistStrength of the angular gap.
 * - Without an assisted target the ball flies to the far edge of the target airspace along its angle.
 * - Ball radius used for hit tests (px, before ball_scale).
 * - Tee positions for the (up to) 2 active balls and the time a fresh ball takes to roll into the strike zone.
 * - Moving target share of spawned targets, and minimum spacing between targets.
 * - Fixed simulation sub-step.
 */
export const ENGINEERING = {
  maxKickAngleDeg: 62,
  ballRadiusPx: 48,
  teeX: [760, 1160] as readonly number[],
  ballRollInS: 0.45,
  movingTargetShare: 0.35,
  minTargetSpacingPx: 230,
  maxStepS: 1 / 60,
} as const;
