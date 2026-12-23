import type { HurdleInputState } from "../../motion/hurdle-input.ts";
import { buildTrack, JUMP_ARC_S, type HurdleSpec, type Track } from "./track.ts";
import { TUNABLES, type BouncyHurdlesTunables, type Difficulty } from "./tunables.ts";

/** Engineering defaults. */
export const METERS_PER_UNIT = 10;
/** Speed response time constant, seconds. */
export const SPEED_TAU_S = 0.25;
/** Clean-clear burst: pace multiplier and duration. */
export const CLEAN_BURST_MULTIPLIER = 1.15;
export const CLEAN_BURST_S = 0.6;
/** A jump clears a hurdle if it started at most this long before the judge window opened. */
export const JUMP_BUFFER_S = 0.25;
/** Race timeout as a multiple of the Designer's target race duration. */
export const TIMEOUT_FACTOR = 3;
export const MAX_STEP_S = 0.1;

export type HurdleOutcome = "pending" | "cleared" | "stumbled" | "graced";

export interface HurdleView extends HurdleSpec {
  outcome: HurdleOutcome;
  /** Distance from the runner to the hurdle, approach units (positive = ahead). */
  gapUnits: number;
  /** Screen baseline y for the renderer, px. */
  baselineY: number;
  telegraphed: boolean;
}

export type Milestone = "halfway" | "final_stretch";

export type BouncyHurdlesEvent =
  | { type: "hurdle_approaching"; runnerId: string; hurdle: HurdleSpec }
  | { type: "jump_started"; runnerId: string }
  | { type: "hurdle_cleared"; runnerId: string; hurdle: HurdleSpec; perfect: boolean; streak: number; points: number }
  | { type: "hurdle_stumbled"; runnerId: string; hurdle: HurdleSpec }
  | { type: "milestone"; runnerId: string; milestone: Milestone; hurdleNumber: number }
  | { type: "race_finished"; runnerId: string; summary: BouncyHurdlesSummary };

export interface BouncyHurdlesSummary {
  difficulty: Difficulty;
  seed: number;
  finishTimeSec: number;
  score: number;
  hurdlesCleared: number;
  hurdlesStumbled: number;
  goldCleared: number;
  bestStreak: number;
  fitPoints: number;
  completed: boolean;
}

export interface RunnerState {
  id: string;
  distanceUnits: number;
  speedUps: number;
  speed01: number;
  jumping: boolean;
  jumpTimerS: number;
  jumpHeight01: number;
  airborne: boolean;
  /** Seconds since the last jump started (Infinity if never). */
  sinceJumpS: number;
  stumbleTimerS: number;
  graceTimerS: number;
  burstTimerS: number;
  streak: number;
  bestStreak: number;
  cleared: number;
  stumbled: number;
  goldCleared: number;
  score: number;
  finished: boolean;
  finishTimeS: number | null;
  outcomes: HurdleOutcome[];
  telegraphed: boolean[];
  milestones: Set<Milestone>;
  jumps: number;
}

export function createRunner(id: string, track: Track): RunnerState {
  return {
    id,
    distanceUnits: 0,
    speedUps: 0,
    speed01: 0,
    jumping: false,
    jumpTimerS: 0,
    jumpHeight01: 0,
    airborne: false,
    sinceJumpS: Infinity,
    stumbleTimerS: 0,
    graceTimerS: 0,
    burstTimerS: 0,
    streak: 0,
    bestStreak: 0,
    cleared: 0,
    stumbled: 0,
    goldCleared: 0,
    score: 0,
    finished: false,
    finishTimeS: null,
    outcomes: track.hurdles.map(() => "pending" as HurdleOutcome),
    telegraphed: track.hurdles.map(() => false),
    milestones: new Set(),
    jumps: 0,
  };
}

export interface SimOptions {
  difficulty?: Difficulty;
  seed?: number;
  tunables?: BouncyHurdlesTunables;
  runnerId?: string;
}

const NEUTRAL: HurdleInputState = { speed01: 0, cadenceHz: 0, justJumped: false, airborne: false, tracked: false, source: "pose" };

/** Perspective depth -> screen y. */
function yAtDepth(depth: number, t: BouncyHurdlesTunables): number {
  return t.track.vanishingPointY + depth * (t.track.nearEdgeY - t.track.vanishingPointY);
}

/**
 * Headless Bouncy Hurdles race. The track is shared; each runner is an independent RunnerState,
 * so HR-3 can add a second runner on the same track by stepping another RunnerState.
 */
export class BouncyHurdlesSim {
  readonly difficulty: Difficulty;
  readonly seed: number;
  readonly tunables: BouncyHurdlesTunables;
  readonly track: Track;
  readonly runner: RunnerState;
  private elapsedS = 0;
  private over = false;
  private timedOut = false;

  constructor(opts: SimOptions = {}) {
    this.difficulty = opts.difficulty ?? "toddler_easy";
    this.seed = (opts.seed ?? 1) >>> 0;
    this.tunables = opts.tunables ?? TUNABLES;
    this.track = buildTrack(this.seed, this.difficulty, this.tunables);
    this.runner = createRunner(opts.runnerId ?? "p1", this.track);
  }

  get elapsedSec(): number {
    return this.elapsedS;
  }

  get isOver(): boolean {
    return this.over;
  }

  /** HR-3: set the shared race clock before stepping additional runners. */
  setClock(s: number): void {
    this.elapsedS = s;
  }

  get timeoutSec(): number {
    return this.tunables.difficulties[this.difficulty].targetRaceDurationS * TIMEOUT_FACTOR;
  }

  step(dtSec: number, input: HurdleInputState = NEUTRAL): BouncyHurdlesEvent[] {
    const events: BouncyHurdlesEvent[] = [];
    if (this.over) return events;
    let remaining = Math.max(0, dtSec);
    while (remaining > 1e-9 && !this.over) {
      const dt = Math.min(MAX_STEP_S, remaining);
      remaining -= dt;
      this.stepRunner(this.runner, dt, input, events);
    }
    return events;
  }

  /** Advance one runner. Pure with respect to other runners: only reads the shared track. */
  stepRunner(r: RunnerState, dt: number, input: HurdleInputState, events: BouncyHurdlesEvent[], advanceClock = true): void {
    if (r.finished) return;
    const t = this.tunables;
    const d = t.difficulties[this.difficulty];
    const ph = this.track.physics;
    if (advanceClock) this.elapsedS += dt;

    // Jump
    r.sinceJumpS += dt;
    if (input.justJumped && !r.jumping) {
      r.jumping = true;
      r.jumpTimerS = 0;
      r.sinceJumpS = 0;
      r.jumps++;
      events.push({ type: "jump_started", runnerId: r.id });
    }
    if (r.jumping) {
      r.jumpTimerS += dt;
      const arc = JUMP_ARC_S[this.difficulty];
      const p = Math.min(1, r.jumpTimerS / arc);
      r.jumpHeight01 = Math.sin(Math.PI * p);
      r.airborne = true;
      if (p >= 1) {
        r.jumping = false;
        r.airborne = false;
        r.jumpHeight01 = 0;
      }
    }

    // Timers
    r.stumbleTimerS = Math.max(0, r.stumbleTimerS - dt);
    r.graceTimerS = Math.max(0, r.graceTimerS - dt);
    r.burstTimerS = Math.max(0, r.burstTimerS - dt);

    // Speed
    const s01 = Math.min(1, Math.max(0, input.speed01));
    r.speed01 = s01;
    let target = ph.nominalSpeedUps * (d.cruiseFloor + (1 - d.cruiseFloor) * s01);
    if (r.burstTimerS > 0) target *= CLEAN_BURST_MULTIPLIER;
    if (r.stumbleTimerS > 0) target *= t.knock.speedMultiplier;
    const a = 1 - Math.exp(-dt / SPEED_TAU_S);
    r.speedUps += (target - r.speedUps) * a;
    r.distanceUnits += r.speedUps * dt;

    // Hurdles
    for (const h of this.track.hurdles) {
      if (r.outcomes[h.index] !== "pending") continue;
      const gap = h.distanceUnits - r.distanceUnits; // positive = hurdle ahead
      if (!r.telegraphed[h.index] && gap <= ph.telegraphStartUnits && gap >= -ph.judgeLateUnits) {
        r.telegraphed[h.index] = true;
        events.push({ type: "hurdle_approaching", runnerId: r.id, hurdle: h });
      }
      // Judge once the runner has passed the late edge of the window.
      if (gap < -ph.judgeLateUnits) {
        this.judge(r, h, events);
      }
    }

    // Finish / timeout
    if (r.distanceUnits >= this.track.finishUnits) {
      this.finish(r, true, events);
    } else if (this.elapsedS >= this.timeoutSec) {
      this.timedOut = true;
      this.finish(r, false, events);
    }
  }

  private judge(r: RunnerState, h: HurdleSpec, events: BouncyHurdlesEvent[]): void {
    const t = this.tunables;
    const ph = this.track.physics;
    // Time available: from JUMP_BUFFER_S before the window opened until the late edge.
    const windowUnits = ph.judgeEarlyUnits + ph.judgeLateUnits;
    const speed = Math.max(r.speedUps, ph.nominalSpeedUps * 0.2);
    const allowedS = JUMP_BUFFER_S + windowUnits / speed + JUMP_ARC_S[this.difficulty] * 0.5;
    const jumped = r.sinceJumpS <= allowedS;
    if (jumped) {
      r.outcomes[h.index] = "cleared";
      r.cleared++;
      if (h.kind === "gold") r.goldCleared++;
      r.streak++;
      r.bestStreak = Math.max(r.bestStreak, r.streak);
      const points = h.kind === "gold" ? t.fitPoints.perGoldClear : t.fitPoints.perStandardClear;
      r.score += points;
      r.burstTimerS = CLEAN_BURST_S;
      // Perfect: the jump started while the hurdle was inside the judge window (near the ideal line).
      const perfect = r.sinceJumpS <= windowUnits / speed + JUMP_ARC_S[this.difficulty] * 0.5;
      events.push({ type: "hurdle_cleared", runnerId: r.id, hurdle: h, perfect, streak: r.streak, points });
    } else if (r.graceTimerS > 0) {
      r.outcomes[h.index] = "graced";
    } else {
      r.outcomes[h.index] = "stumbled";
      r.stumbled++;
      if (t.knock.resetsCleanStreak) r.streak = 0;
      r.score = Math.max(0, r.score - t.knock.scoreDeduction);
      r.stumbleTimerS = t.knock.slowdownMs / 1000;
      r.graceTimerS = t.knock.graceInvulnMs / 1000;
      events.push({ type: "hurdle_stumbled", runnerId: r.id, hurdle: h });
    }
    const judged = r.cleared + r.stumbled + r.outcomes.filter((o) => o === "graced").length;
    const half = Math.ceil(t.totalHurdles / 2);
    if (judged >= half && !r.milestones.has("halfway")) {
      r.milestones.add("halfway");
      events.push({ type: "milestone", runnerId: r.id, milestone: "halfway", hurdleNumber: judged });
    }
    if (h.number === t.totalHurdles - 2 && !r.milestones.has("final_stretch")) {
      r.milestones.add("final_stretch");
      events.push({ type: "milestone", runnerId: r.id, milestone: "final_stretch", hurdleNumber: h.number });
    }
  }

  private finish(r: RunnerState, completed: boolean, events: BouncyHurdlesEvent[]): void {
    r.finished = true;
    r.finishTimeS = this.elapsedS;
    this.over = true;
    events.push({ type: "race_finished", runnerId: r.id, summary: this.summaryFor(r, completed) });
  }

  summaryFor(r: RunnerState = this.runner, completed = r.finished && !this.timedOut): BouncyHurdlesSummary {
    const fp = this.tunables.fitPoints;
    const standardClears = r.cleared - r.goldCleared;
    const clean = completed && r.stumbled === 0 && r.cleared === this.tunables.totalHurdles;
    const fitPoints = fp.effortBase + standardClears * fp.perStandardClear + r.goldCleared * fp.perGoldClear + (clean ? fp.cleanRaceBonus : 0);
    return {
      difficulty: this.difficulty,
      seed: this.seed,
      finishTimeSec: r.finishTimeS ?? this.elapsedS,
      score: r.score,
      hurdlesCleared: r.cleared,
      hurdlesStumbled: r.stumbled,
      goldCleared: r.goldCleared,
      bestStreak: r.bestStreak,
      fitPoints,
      completed,
    };
  }

  summary(): BouncyHurdlesSummary {
    return this.summaryFor(this.runner);
  }

  hurdles(): HurdleView[] {
    const r = this.runner;
    const t = this.tunables;
    const far = (t.track.farEdgeY - t.track.vanishingPointY) / (t.track.nearEdgeY - t.track.vanishingPointY);
    const line = (t.jumpLine.y - t.track.vanishingPointY) / (t.track.nearEdgeY - t.track.vanishingPointY);
    return this.track.hurdles.map((h) => {
      const gap = h.distanceUnits - r.distanceUnits;
      const depth = line + gap * (line - far);
      return { ...h, outcome: r.outcomes[h.index]!, gapUnits: gap, baselineY: yAtDepth(depth, t), telegraphed: r.telegraphed[h.index]! };
    });
  }

  state() {
    const r = this.runner;
    return {
      elapsedSec: this.elapsedS,
      over: this.over,
      distanceUnits: r.distanceUnits,
      distanceMeters: r.distanceUnits * METERS_PER_UNIT,
      speedUps: r.speedUps,
      speedMps: r.speedUps * METERS_PER_UNIT,
      speed01: r.speed01,
      jumping: r.jumping,
      airborne: r.airborne,
      jumpHeight01: r.jumpHeight01,
      jumpTimerS: r.jumpTimerS,
      streak: r.streak,
      bestStreak: r.bestStreak,
      cleared: r.cleared,
      stumbled: r.stumbled,
      score: r.score,
      stumbling: r.stumbleTimerS > 0,
    };
  }
}
