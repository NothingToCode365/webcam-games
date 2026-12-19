import type { LeaderboardStore, RoundRecordResult } from "../../progression/leaderboard.ts";
import type { ResultsCardData } from "../../ui/results-card.ts";
import type { CoconutKickSummary } from "./sim.ts";

type StoreView = Pick<LeaderboardStore, "activePlayer" | "statsFor"> | null;

/** KB-3: maps a finished Coconut Kick round onto the shared ResultsCard. */
export function buildKickResults(summary: CoconutKickSummary | null, record: RoundRecordResult | null, store: StoreView): ResultsCardData {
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
  return {
    gameName: "Coconut Kick",
    playerName: store ? store.activePlayer().name : undefined,
    tiles: [
      { label: "Score", value: String(s?.score ?? 0) },
      { label: "Kicks Landed", value: s ? s.kicksLanded + "/" + s.kicksAttempted : "0" },
      { label: "Best Streak", value: "x" + (s?.bestStreak ?? 0) },
    ],
    fitPoints: s?.fitPoints ?? 0,
    totalBefore: before,
    totalAfter: after,
    lifetimeTotal: after,
    rankedUp: record?.rankedUp ?? false,
    newPersonalBest: record?.isNewPersonalBest ?? false,
  };
}
