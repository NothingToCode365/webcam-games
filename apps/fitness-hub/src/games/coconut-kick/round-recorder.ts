import type { RoundPhase } from "../../game/round-flow.ts";
import type { LeaderboardStore, RoundRecordResult } from "../../progression/leaderboard.ts";
import type { Difficulty } from "./tunables.ts";
import type { CoconutKickSummary } from "./sim.ts";

export interface KickRecorderDeps {
  store: Pick<LeaderboardStore, "recordRound" | "activePlayer">;
}

/**
 * KB-3: records a finished Coconut Kick round exactly once when the flow is in
 * round-over with a real finished simulation. Aborted rounds (Back mid-play) and
 * the dev ?scene=results view (no sim) never record. reset() re-arms the guard
 * for replay().
 */
export class KickRoundRecorder {
  private recorded = false;
  private last: RoundRecordResult | null = null;
  private readonly store: KickRecorderDeps["store"];

  constructor(deps: KickRecorderDeps) {
    this.store = deps.store;
  }

  get hasRecorded(): boolean {
    return this.recorded;
  }

  get lastResult(): RoundRecordResult | null {
    return this.last;
  }

  observe(phase: RoundPhase | null, summary: CoconutKickSummary | null, roundFinished: boolean, difficulty: Difficulty): RoundRecordResult | null {
    if (phase !== "round-over" || this.recorded || !summary || !roundFinished || !summary.completed) return null;
    const s = summary;
    this.recorded = true;
    this.last = this.store.recordRound({
      playerId: this.store.activePlayer().id,
      gameId: "kickball",
      difficulty,
      score: s.score,
      fitPoints: s.fitPoints,
      meta: {
        kicksLanded: s.kicksLanded,
        kicksAttempted: s.kicksAttempted,
        goldenHits: s.goldenHits,
        bestStreak: s.bestStreak,
        bonusTargetCleared: s.bonusTargetCleared,
      },
    });
    return this.last;
  }

  reset(): void {
    this.recorded = false;
    this.last = null;
  }
}
