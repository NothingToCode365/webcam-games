import type { RoundPhase } from "../../game/round-flow.ts";
import type { LeaderboardStore, RoundRecordResult } from "../../progression/leaderboard.ts";
import type { JungleDodgeSummary } from "./sim.ts";
import type { Difficulty } from "./tunables.ts";

export interface RecorderDeps {
  store: Pick<LeaderboardStore, "recordRound" | "activePlayer">;
}

/**
 * Records a Jungle Dodge round exactly once when the flow enters round-over
 * with a finished simulation. Aborted rounds (leaving before round-over) never
 * record. reset() re-arms the guard for the next round (replay).
 */
export class RoundRecorder {
  private recorded = false;
  private last: RoundRecordResult | null = null;
  private readonly store: RecorderDeps["store"];

  constructor(deps: RecorderDeps) {
    this.store = deps.store;
  }

  get hasRecorded(): boolean {
    return this.recorded;
  }

  get lastResult(): RoundRecordResult | null {
    return this.last;
  }

  /** Call on every phase observation. Returns the record result only on the tick that records. */
  observe(phase: RoundPhase | null, summary: JungleDodgeSummary | null, difficulty: Difficulty, roundFinished: boolean): RoundRecordResult | null {
    if (phase !== "round-over" || this.recorded || !summary || !roundFinished) return null;
    this.recorded = true;
    const player = this.store.activePlayer();
    this.last = this.store.recordRound({
      playerId: player.id,
      gameId: "obstacle-course",
      difficulty,
      score: summary.score,
      fitPoints: summary.fitPoints,
      meta: { cleanDodges: summary.clearedCount, bestStreak: summary.maxStreak, bonks: summary.hitCount },
    });
    return this.last;
  }

  /** Re-arm for a new round (replay / new visit). */
  reset(): void {
    this.recorded = false;
    this.last = null;
  }
}
