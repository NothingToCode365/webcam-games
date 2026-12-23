import raw from "./tunables.json" with { type: "json" };

export type Difficulty = "toddler_easy" | "family_standard";
export const DIFFICULTIES: readonly Difficulty[] = ["toddler_easy", "family_standard"];

export type RelaySlot = "p1" | "p2" | "p3" | "p4";
export const RELAY_SLOTS: readonly RelaySlot[] = ["p1", "p2", "p3", "p4"];

export interface RelayDifficultyTunables {
  targetLegDurationS: number;
  maxSpeedMps: number;
  /** Gentle forward creep when the runner is not running (m/s). */
  floorCreepMps: number;
  runMinStepsPerSec: number;
  stepDistanceM: number;
  lungePadIntervalS: number;
  lungePadActiveWindowS: number;
  lungePadBoostM: number;
  lungePadSpeedMult: number;
  lungePadSpeedDurationS: number;
  barrierSpawnIntervalS: number;
  barrierTravelTimeS: number;
  barrierMaxSimultaneous: number;
  bonkSpeedMult: number;
  bonkSlowdownS: number;
  cleanDodgeBonusM: number;
}

export interface PassTheBananaTunables {
  supportedPlayers: readonly number[];
  legDistanceM: number;
  handoffZone: { centerX: number; centerY: number; boxWidthPx: number; boxHeightPx: number };
  handoff: {
    countdownBannerLeadS: number;
    stepInDwellS: number;
    waveToGrabEnabled: boolean;
    waveWristAboveShoulderNorm: number;
    waveHorizontalSwingNorm: number;
    smoothHandoffWindowS: number;
    autoAssistTimeoutS: number;
  };
  fitPoints: {
    baseCompletionPerPlayer: number;
    timeBonusPerSecond: number;
    targetSecondsPerPlayer: number;
    cleanDodgePoints: number;
    lungePadHitPoints: number;
    smoothHandoffBonusPoints: number;
    toddlerCheerFloorPoints: number;
  };
  difficulties: Record<Difficulty, RelayDifficultyTunables>;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
const j = raw as any;

function diff(d: Difficulty): RelayDifficultyTunables {
  const c = j.cadence_and_lunge_thresholds[d];
  const b = j.barriers[d];
  return {
    targetLegDurationS: j.relay_structure.target_leg_duration_s[d],
    maxSpeedMps: j.relay_structure.max_speed_m_per_s[d],
    floorCreepMps: j.relay_structure.gentle_floor_creep_m_per_s[d],
    runMinStepsPerSec: c.run_in_place_min_steps_per_sec,
    stepDistanceM: c.step_distance_m,
    lungePadIntervalS: c.lunge_pad_interval_s,
    lungePadActiveWindowS: c.lunge_pad_active_window_s,
    lungePadBoostM: c.lunge_pad_boost_m,
    lungePadSpeedMult: c.lunge_pad_speed_mult,
    lungePadSpeedDurationS: c.lunge_pad_speed_duration_s,
    barrierSpawnIntervalS: b.spawn_interval_s,
    barrierTravelTimeS: b.travel_time_s,
    barrierMaxSimultaneous: b.max_simultaneous,
    bonkSpeedMult: b.bonk_speed_mult,
    bonkSlowdownS: b.bonk_slowdown_s,
    cleanDodgeBonusM: b.clean_dodge_bonus_m,
  };
}

const hz = j.perspective_track.handoff_zone_px;
const h = j.handoff_transition;
const f = j.team_fit_points_formula;

export const TUNABLES: PassTheBananaTunables = {
  supportedPlayers: [...j.relay_structure.supported_players],
  legDistanceM: j.relay_structure.leg_distance_m,
  handoffZone: { centerX: hz.center[0], centerY: hz.center[1], boxWidthPx: hz.box_width_px, boxHeightPx: hz.box_height_px },
  handoff: {
    countdownBannerLeadS: h.countdown_banner_lead_s,
    stepInDwellS: h.step_in_dwell_s,
    waveToGrabEnabled: h.wave_to_grab_enabled,
    waveWristAboveShoulderNorm: h.wave_wrist_above_shoulder_norm,
    waveHorizontalSwingNorm: h.wave_horizontal_swing_norm,
    smoothHandoffWindowS: h.smooth_handoff_window_s,
    autoAssistTimeoutS: h.auto_assist_timeout_s,
  },
  fitPoints: {
    baseCompletionPerPlayer: f.base_completion_points_per_player,
    // "max(0, round((target_total_s - actual_total_s) * 12)) where target_total_s = 14.0 * num_players"
    timeBonusPerSecond: 12,
    targetSecondsPerPlayer: 14.0,
    cleanDodgePoints: f.clean_dodge_points,
    lungePadHitPoints: f.lunge_pad_hit_points,
    smoothHandoffBonusPoints: f.smooth_handoff_bonus_points,
    toddlerCheerFloorPoints: f.toddler_cheer_floor_points,
  },
  difficulties: { toddler_easy: diff("toddler_easy"), family_standard: diff("family_standard") },
};

/**
 * Engineering defaults (not in Designer's tunables):
 * - hand proximity: closest wrist-to-wrist distance between outgoing and incoming runner,
 *   divided by their average torso height, at or below this counts as a hand touch.
 * - perfect tier: a player-triggered pass within this many seconds of handoff_ready.
 *   Passes up to smooth_handoff_window_s are "good"; later passes and the auto-assist are "assisted".
 * - crisp-handoff speed burst on the next leg reuses the lunge pad sprint burst
 *   (perfect: full multiplier, good: half the extra multiplier, assisted: none).
 */
export const ENGINEERING = {
  handTouchDistanceNorm: 0.6,
  perfectWindowS: 1.5,
  approachingHandoffProgress01: 0.8,
  finalStretchProgress01: 0.75,
  maxStepS: 0.05,
} as const;
