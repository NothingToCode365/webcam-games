import type { LeaderboardStore, RoundRecordResult } from "../../progression/leaderboard.ts";
import type { ResultsCardData } from "../../ui/results-card.ts";
import { formatRaceTime } from "./projection.ts";
import type { BouncyHurdlesSummary } from "./sim.ts";
import type { BouncyHurdles2PSummary } from "./sim2p.ts";
import type { HurdlesRecordOutcome } from "./round-recorder.ts";

type StoreView = Pick<LeaderboardStore, "activePlayer" | "statsFor"> | null;

function totals(record: RoundRecordResult | null, store: StoreView): { before: number; after: number; name?: string } {
  let before = 0;
  let after = 0;
  if (record) {
    before = record.previousTotalFitPoints;
    after = record.totalFitPoints;
  } else if (store) {
    after = store.statsFor(store.activePlayer().id).totalFitPoints;
    before = after;
  }
  return { before, after, name: store ? store.activePlayer().name : undefined };
}

/** 1P mapping to the shared ResultsCard. */
export function buildHurdles1PResults(summary: BouncyHurdlesSummary | null, record: RoundRecordResult | null, store: StoreView): ResultsCardData {
  const t = totals(record, store);
  const s = summary;
  return {
    gameName: "Bouncy Hurdles",
    timeText: s ? formatRaceTime(s.finishTimeSec) : undefined,
    playerName: t.name,
    tiles: [
      { label: "Finish Time", value: s ? formatRaceTime(s.finishTimeSec) : "-" },
      { label: "Hurdles", value: (s?.hurdlesCleared ?? 0) + "/10" },
      { label: "Best Streak", value: "x" + (s?.bestStreak ?? 0) },
    ],
    fitPoints: s?.fitPoints ?? 0,
    totalBefore: t.before,
    totalAfter: t.after,
    lifetimeTotal: t.after,
    rankedUp: record?.rankedUp ?? false,
    newPersonalBest: record?.isNewPersonalBest ?? false,
  };
}

export interface Hurdles2PCompare {
  banner: string;
  p1: { time: string; cleared: string; fitPoints: string };
  p2: { time: string; cleared: string; fitPoints: string };
}

export function winnerBanner(w: BouncyHurdles2PSummary["winner"] | undefined): string {
  return w === "p1" ? "P1 WINS!" : w === "p2" ? "P2 WINS!" : "IT'S A TIE!";
}

/** 2P compact P1 vs P2 comparison shown above the shared ResultsCard. */
export function buildHurdles2PCompare(summary: BouncyHurdles2PSummary | null): Hurdles2PCompare {
  const col = (p: BouncyHurdlesSummary | undefined) => ({
    time: p ? formatRaceTime(p.finishTimeSec) : "-",
    cleared: (p?.hurdlesCleared ?? 0) + "/10",
    fitPoints: "+" + (p?.fitPoints ?? 0) + " FP",
  });
  return { banner: winnerBanner(summary?.winner), p1: col(summary?.p1), p2: col(summary?.p2) };
}

/** 2P mapping to the shared ResultsCard: shows the active player's (P1) Fit Points and rank. */
export function buildHurdles2PResults(summary: BouncyHurdles2PSummary | null, outcome: HurdlesRecordOutcome | null, store: StoreView): ResultsCardData {
  const record = outcome?.p1 ?? null;
  const t = totals(record, store);
  const s = summary;
  return {
    gameName: "Bouncy Hurdles 2P",
    timeText: s ? formatRaceTime(s.raceTimeSec) : undefined,
    playerName: t.name,
    tiles: [
      { label: "Winner", value: s ? (s.winner === "tie" ? "TIE" : s.winner.toUpperCase()) : "-" },
      { label: "P1 Hurdles", value: (s?.p1.hurdlesCleared ?? 0) + "/10" },
      { label: "P2 Hurdles", value: (s?.p2.hurdlesCleared ?? 0) + "/10" },
    ],
    fitPoints: s?.p1.fitPoints ?? 0,
    totalBefore: t.before,
    totalAfter: t.after,
    lifetimeTotal: t.after,
    rankedUp: record?.rankedUp ?? false,
    newPersonalBest: record?.isNewPersonalBest ?? false,
  };
}
