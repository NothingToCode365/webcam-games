import type { DodgeState } from "../../tracking/dodge.ts";
import type { LaneIndex } from "../../tracking/lanes.ts";
import { splitSideOf, type PlayerAction } from "./obstacles.ts";
import { planRound, type ObstaclePlan, type ReachModel } from "./spawn.ts";
import { TUNABLES, type Difficulty, type JungleDodgeTunables, type ObstacleKind } from "./tunables.ts";

export type ObstaclePhase = "approaching" | "judging" | "passed";
export type JudgeResult = "clean" | "bonk" | "grace";

export interface ActiveObstacle extends ObstaclePlan {
  baselineY: number;
  /** 0 at spawn (far edge), 1 at the Action Line. */
  depth: number;
  phase: ObstaclePhase;
  result: JudgeResult | null;
  /** Set once the telegraph time has passed. */
  telegraphDue: boolean;
}

export type JungleDodgeEvent =
  | { type: "obstacle_spawned"; obstacle: ActiveObstacle }
  | { type: "telegraph"; obstacle: ActiveObstacle; cue: "cue_duck_down" | "cue_step_left" | "cue_step_right" }
  | { type: "obstacle_cleared"; obstacle: ActiveObstacle; action: PlayerAction; points: number; streak: number }
  | { type: "obstacle_hit"; obstacle: ActiveObstacle }
  | { type: "obstacle_graced"; obstacle: ActiveObstacle }
  | { type: "streak_milestone"; streak: number }
  | { type: "round_over"; summary: JungleDodgeSummary };

export interface JungleDodgeSummary {
  difficulty: Difficulty;
  seed: number;
  clearedCount: number;
  hitCount: number;
  gracedCount: number;
  maxStreak: number;
  score: number;
  /** Number of judged obstacles. */
  judgedCount: number;
  laneChanges: number;
  crouches: number;
  fitPoints: number;
}

export interface JungleDodgeState {
  elapsedMs: number;
  remainingMs: number;
  over: boolean;
  obstacles: readonly ActiveObstacle[];
  clearedCount: number;
  hitCount: number;
  streak: number;
  maxStreak: number;
  score: number;
}

export interface SimOptions {
  difficulty?: Difficulty;
  seed?: number;
  tunables?: JungleDodgeTunables;
  /** Extra grace after the judge window while the player is untracked (toddler tracking dropout). */
  untrackedGraceMs?: number;
  /** Override the toddler movement budget used for reachability (tests only). */
  reach?: ReachModel;
}

const NEUTRAL: DodgeState = { lane: 1, crouching: false, crouchRatio: 0, normalizedX: 0, tracked: false, source: "pose" };

interface Live extends ActiveObstacle {
  sawCrouch: boolean;
  sawSafeLane: boolean;
  windowEndMs: number | null;
}

/** Headless Jungle Dodge simulation. Feed (dtMs, DodgeState) per step. */
export class JungleDodgeSim {
  readonly difficulty: Difficulty;
  readonly seed: number;
  readonly tunables: JungleDodgeTunables;
  readonly plan: readonly ObstaclePlan[];
  private readonly untrackedGraceMs: number;
  private live: Live[] = [];
  private nextPlan = 0;
  private listeners: ((e: JungleDodgeEvent) => void)[] = [];
  private elapsed = 0;
  private over = false;
  private cleared = 0;
  private hits = 0;
  private graced = 0;
  private streak = 0;
  private maxStreak = 0;
  private score = 0;
  private invulnerableUntil = -Infinity;
  private laneChanges = 0;
  private crouches = 0;
  private lastDodge: DodgeState | null = null;

  constructor(opts: SimOptions = {}) {
    this.difficulty = opts.difficulty ?? "toddler_easy";
    this.seed = opts.seed ?? 1;
    this.tunables = opts.tunables ?? TUNABLES;
    this.untrackedGraceMs = opts.untrackedGraceMs ?? 600;
    this.plan = planRound({ difficulty: this.difficulty, seed: this.seed, tunables: this.tunables, reach: opts.reach });
  }

  on(listener: (e: JungleDodgeEvent) => void): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  private emit(e: JungleDodgeEvent): void {
    for (const l of [...this.listeners]) l(e);
  }

  get roundLengthMs(): number {
    return this.tunables.difficulties[this.difficulty].roundLengthS * 1000;
  }

  state(): JungleDodgeState {
    return {
      elapsedMs: this.elapsed,
      remainingMs: Math.max(0, this.roundLengthMs - this.elapsed),
      over: this.over,
      obstacles: this.live.map((o) => ({ ...o })),
      clearedCount: this.cleared,
      hitCount: this.hits,
      streak: this.streak,
      maxStreak: this.maxStreak,
      score: this.score,
    };
  }

  summary(): JungleDodgeSummary {
    const fp = this.tunables.fitPoints;
    return {
      difficulty: this.difficulty,
      seed: this.seed,
      clearedCount: this.cleared,
      hitCount: this.hits,
      gracedCount: this.graced,
      maxStreak: this.maxStreak,
      score: this.score,
      judgedCount: this.cleared + this.hits + this.graced,
      laneChanges: this.laneChanges,
      crouches: this.crouches,
      fitPoints: fp.effortBase + Math.min(fp.cleanDodgeCap, this.cleared * fp.perCleanDodge) + Math.min(fp.bestStreakCap, this.maxStreak),
    };
  }

  /** Speed multiplier from Family Standard streak bonus (+4% per 5-streak, max +20%). */
  private streakSpeedFactor(): number {
    const d = this.tunables.difficulties[this.difficulty];
    return 1 + Math.min(d.streakSpeedMax, d.streakSpeedPer5 * Math.floor(this.streak / 5));
  }

  step(dtMs: number, dodge: DodgeState = NEUTRAL): void {
    if (this.over || dtMs <= 0) return;
    const dt = Math.min(dtMs, 250);
    const prev = this.elapsed;
    this.elapsed = Math.min(this.roundLengthMs, this.elapsed + dt);
    const t = this.elapsed;

    if (this.lastDodge && dodge.tracked) {
      if (dodge.lane !== this.lastDodge.lane) this.laneChanges++;
      if (dodge.crouching && !this.lastDodge.crouching) this.crouches++;
    }
    this.lastDodge = dodge;

    // Spawn
    while (this.nextPlan < this.plan.length && this.plan[this.nextPlan]!.spawnAtMs <= t) {
      const p = this.plan[this.nextPlan++]!;
      const o: Live = {
        ...p,
        speedPxS: p.speedPxS * this.streakSpeedFactor(),
        baselineY: this.tunables.spawnY,
        depth: 0,
        phase: "approaching",
        result: null,
        telegraphDue: false,
        sawCrouch: false,
        sawSafeLane: false,
        windowEndMs: null,
      };
      // Advance from the actual spawn moment within this step.
      o.baselineY += o.speedPxS * ((t - Math.max(p.spawnAtMs, prev)) / 1000);
      this.live.push(o);
      this.emit({ type: "obstacle_spawned", obstacle: { ...o } });
    }

    const tun = this.tunables;
    for (const o of this.live) {
      if (!(o.spawnAtMs > prev)) o.baselineY += o.speedPxS * (dt / 1000);
      o.depth = (o.baselineY - tun.spawnY) / (tun.actionLineY - tun.spawnY);
      // Resolved obstacles keep travelling to the despawn line so the renderer can show the pass/bonk.
      if (o.phase === "passed") continue;

      if (!o.telegraphDue && t >= o.telegraphAtMs) {
        o.telegraphDue = true;
        this.emit({ type: "telegraph", obstacle: { ...o }, cue: telegraphCue(o, dodge) });
      }

      if (o.baselineY >= tun.judgeBeforeY) {
        if (o.phase === "approaching") o.phase = "judging";
        const inWindow = o.baselineY <= tun.judgeAfterY;
        if (!inWindow && o.windowEndMs === null) o.windowEndMs = t;
        if (dodge.tracked) {
          if (dodge.crouching) o.sawCrouch = true;
          if (this.isSafePosition(o, dodge)) o.sawSafeLane = true;
        }
        const satisfied = o.kind === "crouch_gate" ? o.sawCrouch : o.sawSafeLane;
        if (satisfied) {
          this.resolveClean(o);
          continue;
        }
        // Not yet satisfied: wait until the window (plus untracked grace) ends.
        const graceEnd = tun.judgeAfterY + (dodge.tracked ? 0 : o.speedPxS * (this.untrackedGraceMs / 1000));
        if (o.baselineY > graceEnd) this.resolveMiss(o, t);
        continue;
      }
      if (o.baselineY > tun.judgeAfterY && o.phase !== "judging") {
        // Large step skipped the window: judge on the current state.
        o.phase = "judging";
        if (dodge.tracked && (o.kind === "crouch_gate" ? dodge.crouching : this.isSafePosition(o, dodge))) this.resolveClean(o);
        else this.resolveMiss(o, t);
      }
    }

    for (const o of this.live) {
      if (o.phase !== "passed" && o.baselineY >= tun.despawnY) o.phase = "passed";
    }
    this.live = this.live.filter((o) => o.baselineY < tun.despawnY + 40);

    if (t >= this.roundLengthMs) {
      this.over = true;
      this.emit({ type: "round_over", summary: this.summary() });
    }
  }

  private isSafePosition(o: Live, d: DodgeState): boolean {
    switch (o.kind as ObstacleKind) {
      case "crouch_gate":
        return true;
      case "low_barrier_1lane":
      case "low_barrier_2lane":
        return !o.blockedLanes.includes(d.lane);
      case "split_gate_left_open":
        return splitSideOf(d.normalizedX, d.lane) === "left";
      case "split_gate_right_open":
        return splitSideOf(d.normalizedX, d.lane) === "right";
    }
  }

  private resolveClean(o: Live): void {
    o.phase = "passed";
    o.result = "clean";
    this.cleared++;
    this.streak++;
    this.maxStreak = Math.max(this.maxStreak, this.streak);
    const s = this.tunables.scoring;
    const points = s.cleanPoints + Math.min(s.streakBonusCap, s.streakBonusPer5 * Math.floor(this.streak / 5));
    this.score += points;
    this.emit({ type: "obstacle_cleared", obstacle: { ...o }, action: o.action, points, streak: this.streak });
    if (this.streak % 5 === 0) this.emit({ type: "streak_milestone", streak: this.streak });
  }

  private resolveMiss(o: Live, t: number): void {
    o.phase = "passed";
    if (t < this.invulnerableUntil) {
      // Grace after a bonk: neither clears nor hits, streak untouched.
      o.result = "grace";
      this.graced++;
      this.emit({ type: "obstacle_graced", obstacle: { ...o } });
      return;
    }
    o.result = "bonk";
    this.hits++;
    this.streak = 0;
    this.score += this.tunables.scoring.bonkPoints;
    this.invulnerableUntil = t + this.tunables.invulnerabilityAfterBonkMs;
    this.emit({ type: "obstacle_hit", obstacle: { ...o } });
  }
}

function telegraphCue(o: Live, d: DodgeState): "cue_duck_down" | "cue_step_left" | "cue_step_right" {
  if (o.kind === "crouch_gate") return "cue_duck_down";
  if (o.openSide) return o.openSide === "left" ? "cue_step_left" : "cue_step_right";
  const open = ([0, 1, 2] as LaneIndex[]).filter((l) => !o.blockedLanes.includes(l));
  const target = open.reduce((best, l) => (Math.abs(l - d.lane) < Math.abs(best - d.lane) ? l : best), open[0] ?? 1);
  return target < d.lane ? "cue_step_left" : "cue_step_right";
}
