import { describe, expect, it } from "vitest";
import repoText from "./tunables.json?raw";
import { TUNABLES, parseTunables } from "./tunables.ts";

const designer = JSON.parse(repoText);

describe("Bouncy Hurdles tunables", () => {
  it("repo tunables.json has the Designer's Bouncy Hurdles identity and sections", () => {
    expect(designer.game).toBe("Bouncy Hurdles");
    expect(designer.version).toBe(1);
    for (const k of ["track", "jump_line", "jump_detection", "race_pacing", "fit_points"]) expect(designer[k]).toBeDefined();
  });

  it("matches the Designer's fixed values", () => {
    expect(TUNABLES.totalHurdles).toBe(10);
    expect([...TUNABLES.goldHurdleIndices]).toEqual([5, 9]);
    expect(TUNABLES.finishTapeAfterHurdle).toBe(10);
    expect(TUNABLES.finishTapeDelayS).toBe(1.8);
    expect(TUNABLES.minRecoveryAfterKnockS).toBe(0.65);
    expect(TUNABLES.difficulties.toddler_easy.approachTravelTimeS).toBe(2.35);
    expect(TUNABLES.difficulties.family_standard.approachTravelTimeS).toBe(1.85);
    expect(TUNABLES.difficulties.toddler_easy.spacingBetweenHurdlesS).toBe(3.1);
    expect(TUNABLES.difficulties.family_standard.spacingBetweenHurdlesS).toBe(2.45);
    expect(TUNABLES.difficulties.toddler_easy.targetRaceDurationS).toBe(36);
    expect(TUNABLES.difficulties.family_standard.targetRaceDurationS).toBe(28);
    expect(TUNABLES.knock).toEqual({ speedMultiplier: 0.72, slowdownMs: 850, scoreDeduction: 0, resetsCleanStreak: true, graceInvulnMs: 900 });
    expect(TUNABLES.jumpLine).toEqual({ y: 950, telegraphStartY: 785, telegraphEndY: 928, earlyForgiveY: 895, idealY: 950, lateForgiveY: 992 });
    expect(TUNABLES.jumpCooldownMs).toBe(320);
    expect(TUNABLES.difficulties.toddler_easy.jump).toEqual({ minHipLiftRatio: 0.038, minAnkleLiftRatio: 0.025, minUpwardVelocityHPerS: 0.28, holdAirtimeMs: 80, hurdleVisualScaleY: 0.82 });
    expect(TUNABLES.difficulties.family_standard.jump).toEqual({ minHipLiftRatio: 0.065, minAnkleLiftRatio: 0.045, minUpwardVelocityHPerS: 0.42, holdAirtimeMs: 110, hurdleVisualScaleY: 1 });
    expect(TUNABLES.gold).toEqual({ minHipLiftRatio: 0.082, toddlerOverrideHipLiftRatio: 0.05, hurdleVisualScaleY: 1.12 });
    expect(TUNABLES.fitPoints).toEqual({ effortBase: 60, perStandardClear: 10, perGoldClear: 25, cleanRaceBonus: 30, twoPlayerTeamBonus: 20 });
  });

  it("matches race pacing", () => {
    const rp = designer.race_pacing;
    expect(TUNABLES.totalHurdles).toBe(rp.total_hurdles_per_race);
    expect([...TUNABLES.goldHurdleIndices]).toEqual(rp.bonus_gold_hurdle_indices);
    expect(TUNABLES.finishTapeAfterHurdle).toBe(rp.finish_tape_after_hurdle);
    expect(TUNABLES.finishTapeDelayS).toBe(rp.finish_tape_delay_s);
    expect(TUNABLES.minRecoveryAfterKnockS).toBe(rp.spacing_between_hurdles_s.min_recovery_after_knock_s);
    expect(TUNABLES.difficulties.toddler_easy.approachTravelTimeS).toBe(rp.approach_travel_time_s.toddler_low);
    expect(TUNABLES.difficulties.family_standard.approachTravelTimeS).toBe(rp.approach_travel_time_s.family_standard);
    expect(TUNABLES.difficulties.toddler_easy.spacingBetweenHurdlesS).toBe(rp.spacing_between_hurdles_s.toddler_low);
    expect(TUNABLES.difficulties.family_standard.spacingBetweenHurdlesS).toBe(rp.spacing_between_hurdles_s.family_standard);
    expect(TUNABLES.difficulties.toddler_easy.targetRaceDurationS).toBe(rp.target_race_duration_s.toddler_low);
    expect(TUNABLES.difficulties.family_standard.targetRaceDurationS).toBe(rp.target_race_duration_s.family_standard);
  });

  it("matches knock-over penalty, jump line and jump detection", () => {
    const k = designer.race_pacing.knock_over_penalty;
    expect(TUNABLES.knock).toEqual({ speedMultiplier: k.speed_multiplier, slowdownMs: k.slowdown_duration_ms, scoreDeduction: k.score_deduction, resetsCleanStreak: k.resets_clean_streak, graceInvulnMs: k.grace_invuln_ms });
    const jl = designer.jump_line;
    expect(TUNABLES.jumpLine).toEqual({ y: jl.y_px, telegraphStartY: jl.telegraph_cue_window_y_px[0], telegraphEndY: jl.telegraph_cue_window_y_px[1], earlyForgiveY: jl.judge_window_y_px.early_forgive_y, idealY: jl.judge_window_y_px.ideal_y, lateForgiveY: jl.judge_window_y_px.late_forgive_y });
    expect(TUNABLES.jumpCooldownMs).toBe(designer.jump_detection.jump_cooldown_ms);
    for (const [key, dk] of [["toddler_easy", "toddler_low"], ["family_standard", "family_standard"]] as const) {
      const t = designer.jump_detection.tiers[dk];
      expect(TUNABLES.difficulties[key].jump).toEqual({ minHipLiftRatio: t.min_hip_lift_ratio, minAnkleLiftRatio: t.min_ankle_lift_ratio, minUpwardVelocityHPerS: t.min_upward_velocity_h_per_s, holdAirtimeMs: t.hold_airtime_ms, hurdleVisualScaleY: t.hurdle_visual_scale_y });
    }
    const g = designer.jump_detection.tiers.gold_bonus;
    expect(TUNABLES.gold).toEqual({ minHipLiftRatio: g.min_hip_lift_ratio, toddlerOverrideHipLiftRatio: g.toddler_override_hip_lift_ratio, hurdleVisualScaleY: g.hurdle_visual_scale_y });
  });

  it("matches Fit Points", () => {
    const f = designer.fit_points;
    expect(TUNABLES.fitPoints).toEqual({ effortBase: f.effort_base, perStandardClear: f.per_standard_hurdle_clear, perGoldClear: f.per_gold_bonus_clear, cleanRaceBonus: f.clean_race_bonus, twoPlayerTeamBonus: f.two_player_team_bonus });
  });

  it("rejects bad data", () => {
    expect(() => parseTunables({})).toThrow();
  });
});
