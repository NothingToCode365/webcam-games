import type { LeaderboardStore } from "../../progression/leaderboard.ts";
import type { ResultsCardData } from "../../ui/results-card.ts";
import { formatSplit } from "./hud.ts";
import type { RelayRecordOutcome } from "./round-recorder.ts";
import type { PassTheBananaSummary } from "./sim.ts";

type StoreView = Pick<LeaderboardStore, "activePlayer" | "statsFor"> | null;

export function totalLegsFor(s: PassTheBananaSummary | null, playerCount: number): number {
  const pc = s?.playerCount ?? playerCount;
  return pc === 1 ? 2 : pc;
}

/** RL-3: maps a finished team relay onto the shared ResultsCard (active player's Fit Points, rank and best). */
export function buildRelayResults(
  summary: PassTheBananaSummary | null,
  outcome: RelayRecordOutcome | null,
  store: StoreView,
  playerCount = 2,
): ResultsCardData {
  const record = outcome?.active ?? null;
  let before = 0;
  let after = 0;
  if (record) {
    before = record.previousTotalFitPoints;
    after = record.totalFitPoints;
  } else if (store) {
    after = store.statsFor(store.activePlayer().id).totalFitPoints;
    before = after;
  }
  const s = summary;
  const smooth = s ? s.perfectHandoffs + s.goodHandoffs : 0;
  const pc = s?.playerCount ?? playerCount;
  return {
    gameName: pc <= 1 ? "Pass the Banana Solo" : "Pass the Banana " + pc + "P",
    timeText: s ? formatSplit(s.totalTimeSec) : undefined,
    playerName: store ? store.activePlayer().name : undefined,
    tiles: [
      { label: "Team Time", value: s ? formatSplit(s.totalTimeSec) : "-" },
      { label: "Legs", value: (s?.legsCompleted ?? 0) + "/" + totalLegsFor(s, playerCount) },
      { label: "Smooth Passes", value: String(smooth) },
    ],
    fitPoints: s?.fitPoints ?? 0,
    totalBefore: before,
    totalAfter: after,
    lifetimeTotal: after,
    rankedUp: record?.rankedUp ?? false,
    newPersonalBest: record?.isNewPersonalBest ?? false,
  };
}
