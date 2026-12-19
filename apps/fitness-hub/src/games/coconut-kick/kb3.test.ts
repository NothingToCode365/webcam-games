import { describe, expect, it } from "vitest";
import { LeaderboardStore, type KeyValueStorage } from "../../progression/leaderboard.ts";
import { KickRoundRecorder } from "./round-recorder.ts";
import { buildKickResults } from "./results-data.ts";
import type { CoconutKickSummary } from "./sim.ts";

class Mem implements KeyValueStorage {
  m = new Map<string, string>();
  getItem(k: string) {
    return this.m.has(k) ? this.m.get(k)! : null;
  }
  setItem(k: string, v: string) {
    this.m.set(k, v);
  }
  removeItem(k: string) {
    this.m.delete(k);
  }
}

function sum(score = 120, fitPoints = 60, over: Partial<CoconutKickSummary> = {}): CoconutKickSummary {
  return {
    difficulty: "toddler_easy",
    score,
    kicksLanded: 10,
    kicksAttempted: 14,
    goldenHits: 2,
    bestStreak: 5,
    bonusTargetCleared: true,
    fitPoints,
    completed: true,
    elapsedSec: 60,
    ...over,
  };
}

describe("KB-3 single-record guard", () => {
  it("records exactly once across many round-over ticks", () => {
    const store = new LeaderboardStore(new Mem());
    const rec = new KickRoundRecorder({ store });
    expect(rec.observe("round-over", sum(), true, "toddler_easy")?.recorded).toBe(true);
    for (let i = 0; i < 50; i++) expect(rec.observe("round-over", sum(), true, "toddler_easy")).toBeNull();
    expect(store.statsFor("p1").roundsPlayed).toBe(1);
    expect(store.statsFor("p1").totalFitPoints).toBe(60);
    expect(store.statsFor("p1").bestScore["kickball"]).toBe(120);
    expect(store.statsFor("p2").roundsPlayed).toBe(0);
  });

  it("records for the active player", () => {
    const store = new LeaderboardStore(new Mem());
    store.setActivePlayer("p3");
    const r = new KickRoundRecorder({ store }).observe("round-over", sum(), true, "family_standard")!;
    expect(r.playerId).toBe("p3");
    expect(store.statsFor("p3").totalFitPoints).toBe(60);
    expect(store.statsFor("p1").totalFitPoints).toBe(0);
  });

  it("does not record outside round-over", () => {
    const store = new LeaderboardStore(new Mem());
    const rec = new KickRoundRecorder({ store });
    for (const ph of ["calibrate", "countdown", "play", "paused", null] as const) expect(rec.observe(ph, sum(), true, "toddler_easy")).toBeNull();
    expect(store.statsFor("p1").roundsPlayed).toBe(0);
  });

  it("aborted round records nothing; ?scene=results (no finished sim) records nothing", () => {
    const store = new LeaderboardStore(new Mem());
    const rec = new KickRoundRecorder({ store });
    expect(rec.observe("play", null, false, "toddler_easy")).toBeNull();
    expect(rec.observe("round-over", null, false, "toddler_easy")).toBeNull();
    expect(rec.observe("round-over", sum(), false, "toddler_easy")).toBeNull();
    expect(rec.observe("round-over", sum(10, 5, { completed: false }), true, "toddler_easy")).toBeNull();
    expect(store.statsFor("p1").totalFitPoints).toBe(0);
    expect(rec.hasRecorded).toBe(false);
  });

  it("reset() / replay() re-arms the guard for a second round", () => {
    const store = new LeaderboardStore(new Mem());
    const rec = new KickRoundRecorder({ store });
    rec.observe("round-over", sum(), true, "toddler_easy");
    rec.reset();
    expect(rec.lastResult).toBeNull();
    expect(rec.hasRecorded).toBe(false);
    expect(rec.observe("round-over", sum(80, 40), true, "toddler_easy")).not.toBeNull();
    expect(store.statsFor("p1").roundsPlayed).toBe(2);
    expect(store.statsFor("p1").totalFitPoints).toBe(100);
  });
});

describe("KB-3 results card data", () => {
  it("maps round stats to tiles", () => {
    const d = buildKickResults(sum(), null, null);
    expect(d.gameName).toBe("Coconut Kick");
    expect(d.tiles.map((t) => t.value)).toEqual(["120", "10/14", "x5"]);
    expect(d.fitPoints).toBe(60);
  });

  it("propagates isNewPersonalBest and rankedUp", () => {
    const store = new LeaderboardStore(new Mem());
    const rec = new KickRoundRecorder({ store });
    const r1 = rec.observe("round-over", sum(120, 200), true, "toddler_easy")!;
    const d1 = buildKickResults(sum(120, 200), r1, store);
    expect(d1.newPersonalBest).toBe(true);
    expect(d1.rankedUp).toBe(false);
    expect(d1.totalBefore).toBe(0);
    expect(d1.totalAfter).toBe(200);
    rec.reset();
    const r2 = rec.observe("round-over", sum(80, 100), true, "toddler_easy")!;
    const d2 = buildKickResults(sum(80, 100), r2, store);
    expect(d2.newPersonalBest).toBe(false);
    expect(d2.rankedUp).toBe(true);
    expect(r2.newRank).toBe("rising_star");
    expect(d2.lifetimeTotal).toBe(300);
  });

  it("dev results scene (no record) shows stored lifetime total", () => {
    const store = new LeaderboardStore(new Mem());
    const d = buildKickResults(null, null, store);
    expect(d.totalAfter).toBe(0);
    expect(d.rankedUp).toBe(false);
    expect(d.newPersonalBest).toBe(false);
  });
});
