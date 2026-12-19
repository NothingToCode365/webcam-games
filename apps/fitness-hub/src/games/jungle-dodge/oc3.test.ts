import { describe, expect, it } from "vitest";
import { LeaderboardStore, type KeyValueStorage } from "../../progression/leaderboard.ts";
import { RoundRecorder } from "./round-recorder.ts";
import { buildResultsData } from "./results-data.ts";
import type { JungleDodgeSummary } from "./sim.ts";

class Mem implements KeyValueStorage {
  m = new Map<string, string>();
  getItem(k: string) { return this.m.has(k) ? this.m.get(k)! : null; }
  setItem(k: string, v: string) { this.m.set(k, v); }
  removeItem(k: string) { this.m.delete(k); }
}

function summary(score = 120, fitPoints = 80, cleared = 12, streak = 5, hits = 2): JungleDodgeSummary {
  return { difficulty: "toddler_easy", seed: 1, clearedCount: cleared, hitCount: hits, gracedCount: 0, maxStreak: streak, score, judgedCount: cleared + hits, laneChanges: 3, crouches: 2, fitPoints };
}

describe("RoundRecorder", () => {
  it("records exactly once across many round-over ticks", () => {
    const store = new LeaderboardStore(new Mem());
    const rec = new RoundRecorder({ store });
    const first = rec.observe("round-over", summary(), "toddler_easy", true);
    expect(first?.recorded).toBe(true);
    for (let i = 0; i < 50; i++) expect(rec.observe("round-over", summary(), "toddler_easy", true)).toBeNull();
    expect(store.statsFor("p1").totalFitPoints).toBe(80);
    expect(store.statsFor("p1").roundsPlayed).toBe(1);
  });

  it("does not record outside round-over or when the round did not finish", () => {
    const store = new LeaderboardStore(new Mem());
    const rec = new RoundRecorder({ store });
    for (const p of ["calibrate", "countdown", "play", "paused"] as const) expect(rec.observe(p, summary(), "toddler_easy", true)).toBeNull();
    // aborted: round-over reached without a finished simulation (e.g. dev results scene)
    expect(rec.observe("round-over", summary(), "toddler_easy", false)).toBeNull();
    expect(rec.observe("round-over", null, "toddler_easy", true)).toBeNull();
    expect(store.statsFor("p1").roundsPlayed).toBe(0);
    expect(rec.hasRecorded).toBe(false);
  });

  it("aborted round (Back before round-over) never records; reset re-arms for replay", () => {
    const store = new LeaderboardStore(new Mem());
    const rec = new RoundRecorder({ store });
    rec.observe("play", null, "toddler_easy", false);
    // unmounted: nothing else happens
    expect(store.statsFor("p1").roundsPlayed).toBe(0);
    rec.observe("round-over", summary(100, 70), "toddler_easy", true);
    expect(store.statsFor("p1").roundsPlayed).toBe(1);
    rec.reset();
    expect(rec.hasRecorded).toBe(false);
    const second = rec.observe("round-over", summary(150, 75), "family_standard", true);
    expect(second?.recorded).toBe(true);
    expect(store.statsFor("p1").roundsPlayed).toBe(2);
    expect(store.statsFor("p1").totalFitPoints).toBe(145);
  });

  it("records for the active player with meta", () => {
    const store = new LeaderboardStore(new Mem());
    store.setActivePlayer("p3");
    const rec = new RoundRecorder({ store });
    const r = rec.observe("round-over", summary(), "toddler_easy", true)!;
    expect(r.playerId).toBe("p3");
    expect(store.statsFor("p3").bestScore["obstacle-course"]).toBe(120);
    expect(store.statsFor("p1").roundsPlayed).toBe(0);
  });
});

describe("results card data", () => {
  it("maps summary and record flags into card props", () => {
    const store = new LeaderboardStore(new Mem());
    store.recordRound({ playerId: "p1", gameId: "obstacle-course", difficulty: "toddler_easy", score: 10, fitPoints: 200 });
    const rec = new RoundRecorder({ store });
    const r = rec.observe("round-over", summary(120, 80), "toddler_easy", true)!;
    expect(r.rankedUp).toBe(true);
    expect(r.isNewPersonalBest).toBe(true);
    const d = buildResultsData(summary(120, 80), r, store);
    expect(d.tiles.map((t) => [t.label, t.value])).toEqual([["Score", "120"], ["Clean Dodges", "12"], ["Best Streak", "x5"]]);
    expect(d.fitPoints).toBe(80);
    expect(d.totalBefore).toBe(200);
    expect(d.totalAfter).toBe(280);
    expect(d.rankedUp).toBe(true);
    expect(d.newPersonalBest).toBe(true);
  });

  it("no rank-up or personal best on a weaker second round", () => {
    const store = new LeaderboardStore(new Mem());
    const rec = new RoundRecorder({ store });
    rec.observe("round-over", summary(120, 80), "toddler_easy", true);
    rec.reset();
    const r = rec.observe("round-over", summary(50, 62), "toddler_easy", true)!;
    const d = buildResultsData(summary(50, 62), r, store);
    expect(d.rankedUp).toBe(false);
    expect(d.newPersonalBest).toBe(false);
  });

  it("without a record (dev results scene) shows the stored lifetime total", () => {
    const store = new LeaderboardStore(new Mem());
    store.recordRound({ playerId: "p1", gameId: "obstacle-course", difficulty: "toddler_easy", score: 10, fitPoints: 90 });
    const d = buildResultsData(null, null, store);
    expect(d.totalAfter).toBe(90);
    expect(d.rankedUp).toBe(false);
    expect(d.fitPoints).toBe(60);
  });
});
