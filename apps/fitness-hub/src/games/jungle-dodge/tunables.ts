import raw from "./tunables.json" with { type: "json" };

export type Difficulty = "toddler_easy" | "family_standard";
export const DIFFICULTIES: readonly Difficulty[] = ["toddler_easy", "family_standard"];

/** Weighted obstacle kinds as the Designer names them. split_gate becomes left_open or right_open. */
export type ObstacleKind = "crouch_gate" | "low_barrier_1lane" | "low_barrier_2lane" | "split_gate_left_open" | "split_gate_right_open";

export interface Ramp {
  start: number;
  end: number;
}

export interface DifficultyTunables {
  roundLengthS: number;
  travelTimeS: Ramp;
  speedPxPerS: Ramp;
  /** Family Standard: +4% speed per 5-streak, max +20%. 0 for Toddler Easy. */
  streakSpeedPer5: number;
  streakSpeedMax: number;
  telegraphLeadS: number;
  gapS: Ramp;
  minGapS: number;
  weights: { crouch_gate: number; low_barrier_1lane: number; low_barrier_2lane: number; split_gate: number };
  noRepeatSameActionMoreThan: number;
}

export interface JungleDodgeTunables {
  spawnY: number;
  actionLineY: number;
  despawnY: number;
  judgeBeforeY: number;
  judgeAfterY: number;
  laneWidthActionPx: number;
  actionLineLaneEdgesPx: readonly number[];
  difficulties: Record<Difficulty, DifficultyTunables>;
  crouchGateMinSpacingS: number;
  invulnerabilityAfterBonkMs: number;
  scoring: { cleanPoints: number; streakBonusPer5: number; streakBonusCap: number; bonkPoints: number };
  fitPoints: { effortBase: number; perCleanDodge: number; cleanDodgeCap: number; bestStreakCap: number };
}

class TunableError extends Error {}

function num(v: unknown, path: string): number {
  if (typeof v !== "number" || !Number.isFinite(v)) throw new TunableError("tunable " + path + " must be a finite number");
  return v;
}

function ramp(v: unknown, path: string): Ramp {
  const o = v as { start?: unknown; end?: unknown } | undefined;
  return { start: num(o?.start, path + ".start"), end: num(o?.end, path + ".end") };
}

function obj(v: unknown, path: string): Record<string, unknown> {
  if (!v || typeof v !== "object") throw new TunableError("tunable " + path + " must be an object");
  return v as Record<string, unknown>;
}

/** Parse and validate the Designer's gameplay-tunables.json. Throws TunableError on bad data. */
export function parseTunables(src: unknown): JungleDodgeTunables {
  const d = obj(src, "root");
  const track = obj(d.track, "track");
  const action = obj(d.action_line, "action_line");
  const judge = obj(action.judge_window_px, "action_line.judge_window_px");
  const approach = obj(obj(d.approach, "approach").difficulties, "approach.difficulties");
  const cadence = obj(obj(d.spawn_cadence, "spawn_cadence").difficulties, "spawn_cadence.difficulties");
  const hit = obj(d.hit_rules, "hit_rules");
  const scoring = obj(d.scoring, "scoring");
  const fp = obj(scoring.fit_points, "scoring.fit_points");

  const difficulties = {} as Record<Difficulty, DifficultyTunables>;
  for (const key of DIFFICULTIES) {
    const a = obj(approach[key], "approach." + key);
    const c = obj(cadence[key], "spawn_cadence." + key);
    const w = obj(c.obstacle_weights, "weights." + key);
    const family = key === "family_standard";
    difficulties[key] = {
      roundLengthS: num(a.round_length_s, key + ".round_length_s"),
      travelTimeS: ramp(a.travel_time_spawn_to_action_s, key + ".travel_time"),
      speedPxPerS: ramp(a.speed_px_per_s, key + ".speed"),
      streakSpeedPer5: family ? 0.04 : 0,
      streakSpeedMax: family ? 0.2 : 0,
      telegraphLeadS: num(a.telegraph_lead_s, key + ".telegraph_lead_s"),
      gapS: ramp(c.gap_between_obstacles_s, key + ".gap"),
      minGapS: num(c.min_gap_s, key + ".min_gap_s"),
      weights: {
        crouch_gate: num(w.crouch_gate, "w.crouch_gate"),
        low_barrier_1lane: num(w.low_barrier_1lane, "w.low_barrier_1lane"),
        low_barrier_2lane: num(w.low_barrier_2lane, "w.low_barrier_2lane"),
        split_gate: num(w.split_gate, "w.split_gate"),
      },
      noRepeatSameActionMoreThan: num(c.no_repeat_same_action_more_than, key + ".no_repeat"),
    };
    const t = difficulties[key];
    if (t.minGapS > Math.max(t.gapS.start, t.gapS.end)) throw new TunableError(key + ": min_gap_s exceeds gap range");
  }

  const rules = (obj(d.spawn_cadence, "spawn_cadence").rules ?? []) as string[];
  const spacingRule = rules.find((r) => /crouch gate.*sooner than ([0-9.]+) s/.test(r));
  const spacingMatch = spacingRule ? /sooner than ([0-9.]+) s/.exec(spacingRule) : null;

  const edges = action.lane_edges_px;
  if (!Array.isArray(edges) || edges.length !== 4) throw new TunableError("action_line.lane_edges_px must have 4 entries");

  const actionLineY = num(action.y_px, "action_line.y_px");
  return {
    spawnY: num(track.spawn_baseline_y_px, "track.spawn_baseline_y_px"),
    actionLineY,
    despawnY: num(track.despawn_baseline_y_px, "track.despawn_baseline_y_px"),
    judgeBeforeY: actionLineY - num(judge.before, "judge.before"),
    judgeAfterY: actionLineY + num(judge.after, "judge.after"),
    laneWidthActionPx: num(track.lane_width_at_action_line_px, "track.lane_width_at_action_line_px"),
    actionLineLaneEdgesPx: edges.map((e, i) => num(e, "lane_edges_px[" + i + "]")),
    difficulties,
    crouchGateMinSpacingS: spacingMatch ? Number(spacingMatch[1]) : 2.0,
    invulnerabilityAfterBonkMs: num(hit.invulnerability_after_bonk_ms, "hit_rules.invulnerability_after_bonk_ms"),
    scoring: {
      cleanPoints: num(scoring.clean_dodge_points, "scoring.clean_dodge_points"),
      streakBonusPer5: num(scoring.streak_bonus_per_5, "scoring.streak_bonus_per_5"),
      streakBonusCap: num(scoring.streak_bonus_cap, "scoring.streak_bonus_cap"),
      bonkPoints: num(scoring.bonk_points, "scoring.bonk_points"),
    },
    fitPoints: {
      effortBase: num(fp.effort_base, "fp.effort_base"),
      perCleanDodge: num(fp.per_clean_dodge, "fp.per_clean_dodge"),
      cleanDodgeCap: num(fp.clean_dodge_cap, "fp.clean_dodge_cap"),
      bestStreakCap: 15,
    },
  };
}

export const TUNABLES: JungleDodgeTunables = parseTunables(raw);

/** Linear interpolation over round progress 0..1. */
export function rampAt(r: Ramp, progress: number): number {
  const p = Math.min(1, Math.max(0, progress));
  return r.start + (r.end - r.start) * p;
}

export const DEFAULT_DIFFICULTY: Difficulty = "toddler_easy";

export function isDifficulty(v: unknown): v is Difficulty {
  return v === "toddler_easy" || v === "family_standard";
}
