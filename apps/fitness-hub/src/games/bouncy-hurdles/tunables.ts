import raw from "./tunables.json" with { type: "json" };

export type Difficulty = "toddler_easy" | "family_standard";
export const DIFFICULTIES: readonly Difficulty[] = ["toddler_easy", "family_standard"];

/** The Designer's difficulty keys: toddler_easy is stored as "toddler_low". */
const DESIGNER_KEY: Record<Difficulty, string> = { toddler_easy: "toddler_low", family_standard: "family_standard" };

export interface JumpTierTunables {
  minHipLiftRatio: number;
  minAnkleLiftRatio: number;
  minUpwardVelocityHPerS: number;
  holdAirtimeMs: number;
  hurdleVisualScaleY: number;
}

export interface DifficultyTunables {
  approachTravelTimeS: number;
  spacingBetweenHurdlesS: number;
  targetRaceDurationS: number;
  jump: JumpTierTunables;
  /** Engineering default: fraction of nominal pace kept when the runner stops running (toddler auto-cruise floor). */
  cruiseFloor: number;
}

export interface BouncyHurdlesTunables {
  track: { vanishingPointY: number; farEdgeY: number; nearEdgeY: number };
  jumpLine: { y: number; telegraphStartY: number; telegraphEndY: number; earlyForgiveY: number; idealY: number; lateForgiveY: number };
  jumpCooldownMs: number;
  gold: { minHipLiftRatio: number; toddlerOverrideHipLiftRatio: number; hurdleVisualScaleY: number };
  totalHurdles: number;
  /** 1-based hurdle numbers. */
  goldHurdleIndices: readonly number[];
  finishTapeAfterHurdle: number;
  finishTapeDelayS: number;
  minRecoveryAfterKnockS: number;
  knock: { speedMultiplier: number; slowdownMs: number; scoreDeduction: number; resetsCleanStreak: boolean; graceInvulnMs: number };
  fitPoints: { effortBase: number; perStandardClear: number; perGoldClear: number; cleanRaceBonus: number; twoPlayerTeamBonus: number };
  difficulties: Record<Difficulty, DifficultyTunables>;
}

class TunableError extends Error {}

function num(v: unknown, path: string): number {
  if (typeof v !== "number" || !Number.isFinite(v)) throw new TunableError("tunable " + path + " must be a finite number");
  return v;
}

function obj(v: unknown, path: string): Record<string, unknown> {
  if (!v || typeof v !== "object") throw new TunableError("tunable " + path + " must be an object");
  return v as Record<string, unknown>;
}

/** Toddler Easy keeps a gentle cruise when the child stops running; Family Standard stops. Engineering defaults. */
const CRUISE_FLOOR: Record<Difficulty, number> = { toddler_easy: 0.35, family_standard: 0 };

export function parseTunables(src: unknown): BouncyHurdlesTunables {
  const d = obj(src, "root");
  const track = obj(d.track, "track");
  const jl = obj(d.jump_line, "jump_line");
  const tele = jl.telegraph_cue_window_y_px;
  if (!Array.isArray(tele) || tele.length !== 2) throw new TunableError("jump_line.telegraph_cue_window_y_px must have 2 entries");
  const judge = obj(jl.judge_window_y_px, "jump_line.judge_window_y_px");
  const jd = obj(d.jump_detection, "jump_detection");
  const tiers = obj(jd.tiers, "jump_detection.tiers");
  const rp = obj(d.race_pacing, "race_pacing");
  const approach = obj(rp.approach_travel_time_s, "race_pacing.approach_travel_time_s");
  const spacing = obj(rp.spacing_between_hurdles_s, "race_pacing.spacing_between_hurdles_s");
  const target = obj(rp.target_race_duration_s, "race_pacing.target_race_duration_s");
  const knock = obj(rp.knock_over_penalty, "race_pacing.knock_over_penalty");
  const fp = obj(d.fit_points, "fit_points");
  const goldTier = obj(tiers.gold_bonus, "jump_detection.tiers.gold_bonus");

  const difficulties = {} as Record<Difficulty, DifficultyTunables>;
  for (const key of DIFFICULTIES) {
    const dk = DESIGNER_KEY[key];
    const t = obj(tiers[dk], "jump_detection.tiers." + dk);
    difficulties[key] = {
      approachTravelTimeS: num(approach[dk], "approach." + dk),
      spacingBetweenHurdlesS: num(spacing[dk], "spacing." + dk),
      targetRaceDurationS: num(target[dk], "target." + dk),
      cruiseFloor: CRUISE_FLOOR[key],
      jump: {
        minHipLiftRatio: num(t.min_hip_lift_ratio, dk + ".min_hip_lift_ratio"),
        minAnkleLiftRatio: num(t.min_ankle_lift_ratio, dk + ".min_ankle_lift_ratio"),
        minUpwardVelocityHPerS: num(t.min_upward_velocity_h_per_s, dk + ".velocity"),
        holdAirtimeMs: num(t.hold_airtime_ms, dk + ".hold_airtime_ms"),
        hurdleVisualScaleY: num(t.hurdle_visual_scale_y, dk + ".hurdle_visual_scale_y"),
      },
    };
  }
  const gold = rp.bonus_gold_hurdle_indices;
  if (!Array.isArray(gold)) throw new TunableError("race_pacing.bonus_gold_hurdle_indices must be an array");

  return {
    track: {
      vanishingPointY: num((track.vanishing_point_px as number[])[1], "track.vanishing_point_px[1]"),
      farEdgeY: num(track.far_edge_y_px, "track.far_edge_y_px"),
      nearEdgeY: num(track.near_edge_y_px, "track.near_edge_y_px"),
    },
    jumpLine: {
      y: num(jl.y_px, "jump_line.y_px"),
      telegraphStartY: num(tele[0], "telegraph[0]"),
      telegraphEndY: num(tele[1], "telegraph[1]"),
      earlyForgiveY: num(judge.early_forgive_y, "judge.early_forgive_y"),
      idealY: num(judge.ideal_y, "judge.ideal_y"),
      lateForgiveY: num(judge.late_forgive_y, "judge.late_forgive_y"),
    },
    jumpCooldownMs: num(jd.jump_cooldown_ms, "jump_detection.jump_cooldown_ms"),
    gold: {
      minHipLiftRatio: num(goldTier.min_hip_lift_ratio, "gold.min_hip_lift_ratio"),
      toddlerOverrideHipLiftRatio: num(goldTier.toddler_override_hip_lift_ratio, "gold.toddler_override"),
      hurdleVisualScaleY: num(goldTier.hurdle_visual_scale_y, "gold.hurdle_visual_scale_y"),
    },
    totalHurdles: num(rp.total_hurdles_per_race, "race_pacing.total_hurdles_per_race"),
    goldHurdleIndices: gold.map((g, i) => num(g, "gold index " + i)),
    finishTapeAfterHurdle: num(rp.finish_tape_after_hurdle, "finish_tape_after_hurdle"),
    finishTapeDelayS: num(rp.finish_tape_delay_s, "finish_tape_delay_s"),
    minRecoveryAfterKnockS: num(spacing.min_recovery_after_knock_s, "min_recovery_after_knock_s"),
    knock: {
      speedMultiplier: num(knock.speed_multiplier, "knock.speed_multiplier"),
      slowdownMs: num(knock.slowdown_duration_ms, "knock.slowdown_duration_ms"),
      scoreDeduction: num(knock.score_deduction, "knock.score_deduction"),
      resetsCleanStreak: knock.resets_clean_streak === true,
      graceInvulnMs: num(knock.grace_invuln_ms, "knock.grace_invuln_ms"),
    },
    fitPoints: {
      effortBase: num(fp.effort_base, "fp.effort_base"),
      perStandardClear: num(fp.per_standard_hurdle_clear, "fp.per_standard"),
      perGoldClear: num(fp.per_gold_bonus_clear, "fp.per_gold"),
      cleanRaceBonus: num(fp.clean_race_bonus, "fp.clean_race_bonus"),
      twoPlayerTeamBonus: num(fp.two_player_team_bonus, "fp.two_player_team_bonus"),
    },
    difficulties,
  };
}

export const TUNABLES: BouncyHurdlesTunables = parseTunables(raw);
