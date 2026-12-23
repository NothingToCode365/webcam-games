import type { RoundPhase } from "../../game/round-flow.ts";
import type { LeaderboardStore, RoundRecordResult } from "../../progression/leaderboard.ts";
import type { Difficulty } from "./tunables.ts";
import type { BouncyHurdlesSummary } from "./sim.ts";
import type { BouncyHurdles2PSummary } from "./sim2p.ts";

export interface HurdlesRecorderDeps {
  store: Pick<LeaderboardStore, "recordRound" | "activePlayer" | "players">;
}

export interface HurdlesRecordOutcome {
  /** Active family player (P1 in 2P). */
  p1: RoundRecordResult;
  /** Second profile in 2P, or null when there is no other profile / in 1P. */
  p2: RoundRecordResult | null;
}

/** Next profile after the active one in the profile list (wraps), or null if it is the only profile. */
export function secondProfileId(store: Pick<LeaderboardStore, "activePlayer" | "players">): string | null {
  const players = store.players();
  if (players.length < 2) return null;
  const active = store.activePlayer().id;
  const i = players.findIndex((p) => p.id === active);
  const next = players[(Math.max(0, i) + 1) % players.length]!;
  return next.id === active ? null : next.id;
}

/**
 * HR-4: records a finished Bouncy Hurdles race (1P or 2P) exactly once when the
 * flow is in round-over with a real finished simulation. Aborted races (Back
 * before the finish) and the dev ?scene=results view (no sim) never record.
 * reset() re-arms the guard for replay().
 */
export class HurdlesRoundRecorder {
  private recorded = false;
  private last: HurdlesRecordOutcome | null = null;
  private readonly store: HurdlesRecorderDeps["store"];

  constructor(deps: HurdlesRecorderDeps) {
    this.store = deps.store;
  }

  get hasRecorded(): boolean {
    return this.recorded;
  }

  get lastResult(): HurdlesRecordOutcome | null {
    return this.last;
  }

  observe1P(phase: RoundPhase | null, summary: BouncyHurdlesSummary | null, difficulty: Difficulty, raceFinished: boolean): HurdlesRecordOutcome | null {
    if (!this.canRecord(phase, !!summary, raceFinished)) return null;
    const s = summary!;
    this.recorded = true;
    const player = this.store.activePlayer();
    const p1 = this.store.recordRound({
      playerId: player.id,
      gameId: "hurdle-race",
      difficulty,
      score: s.score,
      fitPoints: s.fitPoints,
      meta: { finishTimeSec: s.finishTimeSec, hurdlesCleared: s.hurdlesCleared, goldCleared: s.goldCleared, bestStreak: s.bestStreak, mode: "1p" },
    });
    this.last = { p1, p2: null };
    return this.last;
  }

  observe2P(phase: RoundPhase | null, summary: BouncyHurdles2PSummary | null, difficulty: Difficulty, raceFinished: boolean): HurdlesRecordOutcome | null {
    if (!this.canRecord(phase, !!summary, raceFinished)) return null;
    const s = summary!;
    this.recorded = true;
    const active = this.store.activePlayer();
    const p1 = this.store.recordRound({
      playerId: active.id,
      gameId: "hurdle-race",
      difficulty,
      score: s.p1.score,
      fitPoints: s.p1.fitPoints,
      meta: { mode: "2p", slot: "p1", winner: s.winner, finishTimeSec: s.p1.finishTimeSec, hurdlesCleared: s.p1.hurdlesCleared },
    });
    let p2: RoundRecordResult | null = null;
    const second = secondProfileId(this.store);
    if (second) {
      p2 = this.store.recordRound({
        playerId: second,
        gameId: "hurdle-race",
        difficulty,
        score: s.p2.score,
        fitPoints: s.p2.fitPoints,
        meta: { mode: "2p", slot: "p2", winner: s.winner, finishTimeSec: s.p2.finishTimeSec, hurdlesCleared: s.p2.hurdlesCleared },
      });
    }
    this.last = { p1, p2 };
    return this.last;
  }

  private canRecord(phase: RoundPhase | null, hasSummary: boolean, finished: boolean): boolean {
    return phase === "round-over" && !this.recorded && hasSummary && finished;
  }

  reset(): void {
    this.recorded = false;
    this.last = null;
  }
}
