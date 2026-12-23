import type { RoundPhase } from "../../game/round-flow.ts";
import type { LeaderboardStore, RoundRecordResult } from "../../progression/leaderboard.ts";
import type { PassTheBananaSummary } from "./sim.ts";

export interface RelayRecorderDeps {
  store: Pick<LeaderboardStore, "recordRound" | "activePlayer" | "players">;
}

export interface RelayRecordOutcome {
  /** Active family player (the team's first recorded profile). */
  active: RoundRecordResult;
  /** One result per participating profile, starting at the active player and wrapping through the profile list. */
  records: RoundRecordResult[];
}

/**
 * Family profiles that take part in a relay: the active player first, then the
 * next profiles in list order (wrapping), up to playerCount profiles. Each
 * profile appears at most once, so a family with fewer profiles than runners
 * never gets the same profile recorded twice.
 */
export function participatingProfileIds(store: Pick<LeaderboardStore, "activePlayer" | "players">, playerCount: number): string[] {
  const players = store.players();
  if (players.length === 0) return [];
  const active = store.activePlayer().id;
  const start = Math.max(0, players.findIndex((p) => p.id === active));
  const n = Math.min(players.length, Math.max(1, Math.floor(playerCount)));
  const out: string[] = [];
  for (let k = 0; k < n; k++) {
    const id = players[(start + k) % players.length]!.id;
    if (!out.includes(id)) out.push(id);
  }
  return out;
}

/**
 * RL-3: records a finished Pass the Banana relay exactly once when the flow is
 * in round-over with a real finished simulation. Aborted relays (Back mid-play)
 * and the dev ?scene=results view (no sim) never record. reset() re-arms the
 * guard for replay().
 */
export class RelayRoundRecorder {
  private recorded = false;
  private last: RelayRecordOutcome | null = null;
  private readonly store: RelayRecorderDeps["store"];

  constructor(deps: RelayRecorderDeps) {
    this.store = deps.store;
  }

  get hasRecorded(): boolean {
    return this.recorded;
  }

  get lastResult(): RelayRecordOutcome | null {
    return this.last;
  }

  observe(phase: RoundPhase | null, summary: PassTheBananaSummary | null, relayFinished: boolean): RelayRecordOutcome | null {
    if (phase !== "round-over" || this.recorded || !summary || !relayFinished || !summary.completed) return null;
    const s = summary;
    this.recorded = true;
    const meta = {
      totalTimeSec: s.totalTimeSec,
      legsCompleted: s.legsCompleted,
      perfectHandoffs: s.perfectHandoffs,
      goodHandoffs: s.goodHandoffs,
      assistedHandoffs: s.assistedHandoffs,
      playerCount: s.playerCount,
    };
    const records = participatingProfileIds(this.store, s.playerCount).map((playerId) =>
      this.store.recordRound({ playerId, gameId: "relay", difficulty: s.difficulty, score: s.score, fitPoints: s.fitPoints, meta: { ...meta } }),
    );
    if (records.length === 0) {
      const active = this.store.activePlayer();
      records.push(this.store.recordRound({ playerId: active.id, gameId: "relay", difficulty: s.difficulty, score: s.score, fitPoints: s.fitPoints, meta: { ...meta } }));
    }
    this.last = { active: records[0]!, records };
    return this.last;
  }

  reset(): void {
    this.recorded = false;
    this.last = null;
  }
}
