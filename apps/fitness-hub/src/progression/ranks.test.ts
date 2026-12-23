import { describe, expect, it } from "vitest";
import { MAX_RANK, RANKS, didRankUp, getRankForPoints, getRankProgress } from "./ranks.ts";

describe("rank ladder (Designer thresholds)", () => {
  it("has the four locked ranks, thresholds and badge keys", () => {
    expect(RANKS.map((r) => [r.name, r.threshold, r.badge])).toEqual([
      ["Rookie", 0, "badge_rank_rookie"],
      ["Rising Star", 250, "badge_rank_rising_star"],
      ["All-Star", 750, "badge_rank_all_star"],
      ["Legend", 1500, "badge_rank_legend"],
    ]);
    expect(MAX_RANK.name).toBe("Legend");
  });

  it("0 points is Rookie", () => {
    expect(getRankForPoints(0).name).toBe("Rookie");
  });

  it("exact thresholds belong to the new rank; one below stays", () => {
    expect(getRankForPoints(249).name).toBe("Rookie");
    expect(getRankForPoints(250).name).toBe("Rising Star");
    expect(getRankForPoints(749).name).toBe("Rising Star");
    expect(getRankForPoints(750).name).toBe("All-Star");
    expect(getRankForPoints(1499).name).toBe("All-Star");
    expect(getRankForPoints(1500).name).toBe("Legend");
  });

  it("caps at Legend and treats bad input as 0", () => {
    expect(getRankForPoints(99999).name).toBe("Legend");
    expect(getRankForPoints(-50).name).toBe("Rookie");
    expect(getRankForPoints(NaN).name).toBe("Rookie");
  });

  it("progress math", () => {
    const a = getRankProgress(0);
    expect(a.fraction).toBe(0);
    expect(a.pointsToNext).toBe(250);
    expect(a.next?.name).toBe("Rising Star");
    const b = getRankProgress(125);
    expect(b.fraction).toBeCloseTo(0.5);
    const c = getRankProgress(515);
    expect(c.rank.name).toBe("Rising Star");
    expect(c.next?.name).toBe("All-Star");
    expect(c.pointsToNext).toBe(235);
    expect(c.fraction).toBeCloseTo((515 - 250) / 500);
    const d = getRankProgress(250);
    expect(d.fraction).toBe(0);
    const e = getRankProgress(1500);
    expect(e.atMaxRank).toBe(true);
    expect(e.fraction).toBe(1);
    expect(e.next).toBeNull();
    expect(e.pointsToNext).toBe(0);
  });

  it("rank-up detection", () => {
    expect(didRankUp(0, 100)).toBe(false);
    expect(didRankUp(200, 250)).toBe(true);
    expect(didRankUp(250, 300)).toBe(false);
    expect(didRankUp(100, 1600)).toBe(true);
    expect(didRankUp(1500, 5000)).toBe(false);
    expect(didRankUp(800, 100)).toBe(false);
  });
});
