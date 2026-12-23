/**
 * Rank Ladder (Designer's hub kit, ui-tunables.json fit_points.rank_thresholds):
 * Rookie 0, Rising Star 250, All-Star 750, Legend 1500.
 */

export type RankId = "rookie" | "rising_star" | "all_star" | "legend";

export interface RankDef {
  id: RankId;
  name: string;
  /** Lifetime Fit Points needed to reach this rank. */
  threshold: number;
  /** Badge asset key under public/assets/hub/. */
  badge: string;
  index: number;
}

export const RANKS: readonly RankDef[] = [
  { id: "rookie", name: "Rookie", threshold: 0, badge: "badge_rank_rookie", index: 0 },
  { id: "rising_star", name: "Rising Star", threshold: 250, badge: "badge_rank_rising_star", index: 1 },
  { id: "all_star", name: "All-Star", threshold: 750, badge: "badge_rank_all_star", index: 2 },
  { id: "legend", name: "Legend", threshold: 1500, badge: "badge_rank_legend", index: 3 },
];

export const MAX_RANK: RankDef = RANKS[RANKS.length - 1]!;

function clean(points: number): number {
  return Number.isFinite(points) ? Math.max(0, Math.floor(points)) : 0;
}

/** Highest rank whose threshold is <= totalFitPoints. */
export function getRankForPoints(totalFitPoints: number): RankDef {
  const p = clean(totalFitPoints);
  let r = RANKS[0]!;
  for (const rank of RANKS) if (p >= rank.threshold) r = rank;
  return r;
}

export interface RankProgress {
  rank: RankDef;
  /** Next rank, or null at Legend. */
  next: RankDef | null;
  totalFitPoints: number;
  /** Points earned within the current rank band. */
  pointsIntoRank: number;
  /** Size of the current band, 0 at max rank. */
  bandSize: number;
  /** Points still needed for the next rank, 0 at max rank. */
  pointsToNext: number;
  /** 0..1 progress through the current band; 1 at max rank. */
  fraction: number;
  atMaxRank: boolean;
}

export function getRankProgress(totalFitPoints: number): RankProgress {
  const p = clean(totalFitPoints);
  const rank = getRankForPoints(p);
  const next = RANKS[rank.index + 1] ?? null;
  if (!next) {
    return { rank, next: null, totalFitPoints: p, pointsIntoRank: p - rank.threshold, bandSize: 0, pointsToNext: 0, fraction: 1, atMaxRank: true };
  }
  const bandSize = next.threshold - rank.threshold;
  const into = p - rank.threshold;
  return {
    rank,
    next,
    totalFitPoints: p,
    pointsIntoRank: into,
    bandSize,
    pointsToNext: next.threshold - p,
    fraction: Math.min(1, Math.max(0, into / bandSize)),
    atMaxRank: false,
  };
}

/** True when the rank after is strictly higher than the rank before. */
export function didRankUp(beforePoints: number, afterPoints: number): boolean {
  return getRankForPoints(afterPoints).index > getRankForPoints(beforePoints).index;
}
