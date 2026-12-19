import type { HurdleInputState } from "../../motion/hurdle-input.ts";
import {
  BouncyHurdlesSim,
  MAX_STEP_S,
  createRunner,
  type BouncyHurdlesEvent,
  type BouncyHurdlesSummary,
  type HurdleView,
  type RunnerState,
} from "./sim.ts";
import type { Track } from "./track.ts";
import type { Difficulty } from "./tunables.ts";

export type PlayerTag = "p1" | "p2";

/** Seconds after the first runner crosses the finish before the race ends even if the other has not finished. */
export const POST_WINNER_GRACE_S = 6;

export type Tagged2PEvent = BouncyHurdlesEvent & { player: PlayerTag };

export interface Player2PResult extends BouncyHurdlesSummary {
  player: PlayerTag;
  /** True when this runner crossed the finish tape. */
  crossedFinish: boolean;
}

export interface BouncyHurdles2PSummary {
  difficulty: Difficulty;
  seed: number;
  p1: Player2PResult;
  p2: Player2PResult;
  winner: PlayerTag | "tie";
  bothFinished: boolean;
  raceTimeSec: number;
}

export interface Sim2POptions {
  difficulty?: Difficulty;
  seed?: number;
  postWinnerGraceS?: number;
}

const NEUTRAL: HurdleInputState = { speed01: 0, cadenceHz: 0, justJumped: false, airborne: false, tracked: false, source: "pose" };

/**
 * Two independent RunnerStates on one shared seeded track. Physics is HR-1's stepRunner;
 * this class only owns the shared clock, race end rules and the 2P summary.
 */
export class BouncyHurdles2PSim {
  readonly base: BouncyHurdlesSim;
  readonly p1: RunnerState;
  readonly p2: RunnerState;
  readonly postWinnerGraceS: number;
  private elapsedS = 0;
  private over = false;
  private winnerAtS: number | null = null;
  private endedByGrace = false;

  constructor(opts: Sim2POptions = {}) {
    this.base = new BouncyHurdlesSim({ difficulty: opts.difficulty ?? "toddler_easy", seed: opts.seed ?? 1 });
    this.p1 = createRunner("p1", this.base.track);
    this.p2 = createRunner("p2", this.base.track);
    this.postWinnerGraceS = opts.postWinnerGraceS ?? POST_WINNER_GRACE_S;
  }

  get track(): Track {
    return this.base.track;
  }

  get difficulty(): Difficulty {
    return this.base.difficulty;
  }

  get elapsedSec(): number {
    return this.elapsedS;
  }

  get isOver(): boolean {
    return this.over;
  }

  runner(p: PlayerTag): RunnerState {
    return p === "p1" ? this.p1 : this.p2;
  }

  step(dtSec: number, inputs: { p1?: HurdleInputState; p2?: HurdleInputState } = {}): Tagged2PEvent[] {
    const out: Tagged2PEvent[] = [];
    if (this.over) return out;
    let remaining = Math.max(0, dtSec);
    while (remaining > 1e-9 && !this.over) {
      const dt = Math.min(MAX_STEP_S, remaining);
      remaining -= dt;
      this.elapsedS += dt;
      this.base.setClock(this.elapsedS);
      for (const tag of ["p1", "p2"] as PlayerTag[]) {
        const ev: BouncyHurdlesEvent[] = [];
        this.base.stepRunner(this.runner(tag), dt, (tag === "p1" ? inputs.p1 : inputs.p2) ?? NEUTRAL, ev, false);
        for (const e of ev) out.push({ ...e, player: tag });
      }
      const f1 = this.p1.finished;
      const f2 = this.p2.finished;
      if (this.winnerAtS === null && (f1 || f2)) this.winnerAtS = this.elapsedS;
      if (f1 && f2) {
        this.over = true;
      } else if (this.winnerAtS !== null && this.elapsedS - this.winnerAtS >= this.postWinnerGraceS) {
        this.over = true;
        this.endedByGrace = true;
      }
    }
    return out;
  }

  private result(tag: PlayerTag): Player2PResult {
    const r = this.runner(tag);
    const s = this.base.summaryFor(r, r.finished);
    const bonus = this.base.tunables.fitPoints.twoPlayerTeamBonus;
    return { ...s, fitPoints: s.fitPoints + bonus, player: tag, crossedFinish: r.finished && r.distanceUnits >= this.track.finishUnits };
  }

  summary(): BouncyHurdles2PSummary {
    const p1 = this.result("p1");
    const p2 = this.result("p2");
    let winner: PlayerTag | "tie";
    const c1 = p1.crossedFinish;
    const c2 = p2.crossedFinish;
    if (c1 && c2) {
      winner = Math.abs(p1.finishTimeSec - p2.finishTimeSec) < 1e-6 ? "tie" : p1.finishTimeSec < p2.finishTimeSec ? "p1" : "p2";
    } else if (c1) winner = "p1";
    else if (c2) winner = "p2";
    else winner = "tie";
    return {
      difficulty: this.difficulty,
      seed: this.base.seed,
      p1,
      p2,
      winner,
      bothFinished: c1 && c2,
      raceTimeSec: this.elapsedS,
    };
  }

  hurdles(tag: PlayerTag): HurdleView[] {
    // Reuse HR-1's view builder by temporarily pointing it at the requested runner.
    const saved = this.base.runner;
    (this.base as unknown as { runner: RunnerState }).runner = this.runner(tag);
    const v = this.base.hurdles();
    (this.base as unknown as { runner: RunnerState }).runner = saved;
    return v;
  }

  get endedEarlyByGrace(): boolean {
    return this.endedByGrace;
  }
}
