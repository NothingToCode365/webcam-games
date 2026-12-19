import type { LeaderboardStore, RoundRecordResult } from "../../progression/leaderboard.ts";
import type { ResultsCardData } from "../../ui/results-card.ts";
import type { JungleDodgeSummary } from "./sim.ts";

/**
 * Pure mapping from a finished Jungle Dodge round (and its recordRound result)
 * to the shared ResultsCard data.
 */
export function buildResultsData(summary: JungleDodgeSummary | null, record: RoundRecordResult | null, store: Pick<LeaderboardStore, "activePlayer" | "statsFor"> | null): ResultsCardData {
  const s = summary;
  let totalBefore = 0;
  let totalAfter = 0;
  let playerName: string | undefined;
  if (record) {
    totalBefore = record.previousTotalFitPoints;
    totalAfter = record.totalFitPoints;
  } else if (store) {
    const p = store.activePlayer();
    totalAfter = store.statsFor(p.id).totalFitPoints;
    totalBefore = totalAfter;
  }
  if (store) playerName = store.activePlayer().name;
  return {
    gameName: "Jungle Dodge",
    timeText: "1:00",
    playerName,
    tiles: [
      { label: "Score", value: String(s?.score ?? 0) },
      { label: "Clean Dodges", value: String(s?.clearedCount ?? 0) },
      { label: "Best Streak", value: "x" + (s?.maxStreak ?? 0) },
    ],
    fitPoints: s?.fitPoints ?? 60,
    totalBefore,
    totalAfter,
    lifetimeTotal: totalAfter,
    rankedUp: record?.rankedUp ?? false,
    newPersonalBest: record?.isNewPersonalBest ?? false,
  };
}
