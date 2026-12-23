import { describe, expect, it } from "vitest";
import { LeaderboardStore, type KeyValueStorage } from "../../progression/leaderboard.ts";
import { HurdlesRoundRecorder, secondProfileId } from "./round-recorder.ts";
import { buildHurdles1PResults, buildHurdles2PCompare, buildHurdles2PResults } from "./results-data.ts";
import type { BouncyHurdlesSummary } from "./sim.ts";
import type { BouncyHurdles2PSummary, Player2PResult } from "./sim2p.ts";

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

function s1(score = 110, fitPoints = 200): BouncyHurdlesSummary {
  return { difficulty: "toddler_easy", seed: 1, finishTimeSec: 31.5, score, hurdlesCleared: 9, hurdlesStumbled: 1, goldCleared: 2, bestStreak: 6, fitPoints, completed: true };
}

function pr(player: "p1" | "p2", score: number, fitPoints: number, t: number): Player2PResult {
  return { ...s1(score, fitPoints), finishTimeSec: t, player, crossedFinish: true };
}

function s2(winner: BouncyHurdles2PSummary["winner"] = "p1"): BouncyHurdles2PSummary {
  return { difficulty: "toddler_easy", seed: 1, p1: pr("p1", 130, 240, 31.7), p2: pr("p2", 100, 190, 33.1), winner, bothFinished: true, raceTimeSec: 33.1 };
}

describe("HR-4 single-record guard", () => {
  it("1P records exactly once across many round-over ticks", () => {
    const store = new LeaderboardStore(new Mem());
    const rec = new HurdlesRoundRecorder({ store });
    expect(rec.observe1P("round-over", s1(), "toddler_easy", true)?.p1.recorded).toBe(true);
    for (let i = 0; i < 50; i++) expect(rec.observe1P("round-over", s1(), "toddler_easy", true)).toBeNull();
    expect(store.statsFor("p1").totalFitPoints).toBe(200);
    expect(store.statsFor("p1").roundsPlayed).toBe(1);
    expect(store.statsFor("p1").bestScore["hurdle-race"]).toBe(110);
  });

  it("2P records exactly once across many round-over ticks", () => {
    const store = new LeaderboardStore(new Mem());
    const rec = new HurdlesRoundRecorder({ store });
    expect(rec.observe2P("round-over", s2(), "toddler_easy", true)).not.toBeNull();
    for (let i = 0; i < 50; i++) expect(rec.observe2P("round-over", s2(), "toddler_easy", true)).toBeNull();
    expect(store.statsFor("p1").roundsPlayed).toBe(1);
    expect(store.statsFor("p2").roundsPlayed).toBe(1);
  });

  it("aborted race records nothing; ?scene=results (no finished sim) records nothing", () => {
    const store = new LeaderboardStore(new Mem());
    const rec = new HurdlesRoundRecorder({ store });
    for (const ph of ["calibrate", "countdown", "play", "paused"] as const) {
      expect(rec.observe1P(ph, s1(), "toddler_easy", true)).toBeNull();
      expect(rec.observe2P(ph, s2(), "toddler_easy", true)).toBeNull();
    }
    expect(rec.observe1P("round-over", null, "toddler_easy", true)).toBeNull();
    expect(rec.observe1P("round-over", s1(), "toddler_easy", false)).toBeNull();
    expect(rec.observe2P("round-over", s2(), "toddler_easy", false)).toBeNull();
    expect(store.statsFor("p1").totalFitPoints).toBe(0);
    expect(rec.hasRecorded).toBe(false);
  });

  it("replay() reset re-arms the guard for a second race", () => {
    const store = new LeaderboardStore(new Mem());
    const rec = new HurdlesRoundRecorder({ store });
    rec.observe1P("round-over", s1(110, 200), "toddler_easy", true);
    rec.reset();
    expect(rec.lastResult).toBeNull();
    expect(rec.observe1P("round-over", s1(120, 220), "toddler_easy", true)).not.toBeNull();
    expect(store.statsFor("p1").totalFitPoints).toBe(420);
    expect(store.statsFor("p1").roundsPlayed).toBe(2);
  });
});

describe("HR-4 2P Family League recording", () => {
  it("records P1 for the active player and P2 for the next profile, both with the +20 FP bonus", () => {
    const store = new LeaderboardStore(new Mem());
    const rec = new HurdlesRoundRecorder({ store });
    const r = rec.observe2P("round-over", s2(), "toddler_easy", true)!;
    expect(r.p1.playerId).toBe("p1");
    expect(r.p2?.playerId).toBe("p2");
    expect(store.statsFor("p1").totalFitPoints).toBe(240);
    expect(store.statsFor("p2").totalFitPoints).toBe(190);
  });

  it("second profile is the next in list after the active player (wraps)", () => {
    const store = new LeaderboardStore(new Mem());
    store.setActivePlayer("p4");
    expect(secondProfileId(store)).toBe("p1");
    store.setActivePlayer("p2");
    expect(secondProfileId(store)).toBe("p3");
    const rec = new HurdlesRoundRecorder({ store });
    const r = rec.observe2P("round-over", s2("p2"), "toddler_easy", true)!;
    expect(r.p1.playerId).toBe("p2");
    expect(r.p2?.playerId).toBe("p3");
  });
});

describe("HR-4 results card data", () => {
  it("1P propagates isNewPersonalBest and rankedUp", () => {
    const store = new LeaderboardStore(new Mem());
    const rec = new HurdlesRoundRecorder({ store });
    const r1 = rec.observe1P("round-over", s1(110, 200), "toddler_easy", true)!;
    const d1 = buildHurdles1PResults(s1(110, 200), r1.p1, store);
    expect(d1.newPersonalBest).toBe(true);
    expect(d1.rankedUp).toBe(false);
    expect(d1.fitPoints).toBe(200);
    expect(d1.totalAfter).toBe(200);
    expect(d1.tiles.map((t) => t.value)).toEqual(["31.5s", "9/10", "x6"]);
    rec.reset();
    const r2 = rec.observe1P("round-over", s1(90, 100), "toddler_easy", true)!;
    const d2 = buildHurdles1PResults(s1(90, 100), r2.p1, store);
    expect(d2.newPersonalBest).toBe(false);
    expect(d2.rankedUp).toBe(true);
    expect(r2.p1.newRank).toBe("rising_star");
  });

  it("2P shows winner banner, comparison and active player's FP/rank", () => {
    const store = new LeaderboardStore(new Mem());
    const rec = new HurdlesRoundRecorder({ store });
    const r = rec.observe2P("round-over", s2("tie"), "toddler_easy", true)!;
    const d = buildHurdles2PResults(s2("tie"), r, store);
    expect(d.fitPoints).toBe(240);
    expect(d.totalAfter).toBe(240);
    expect(d.newPersonalBest).toBe(true);
    expect(d.tiles[0]!.value).toBe("TIE");
    const c = buildHurdles2PCompare(s2("tie"));
    expect(c.banner).toBe("IT'S A TIE!");
    expect(buildHurdles2PCompare(s2("p2")).banner).toBe("P2 WINS!");
    expect(c.p1.fitPoints).toBe("+240 FP");
    expect(c.p2.cleared).toBe("9/10");
  });

  it("dev results scene (no record) shows stored lifetime total", () => {
    const store = new LeaderboardStore(new Mem());
    const d = buildHurdles1PResults(null, null, store);
    expect(d.totalAfter).toBe(0);
    expect(d.rankedUp).toBe(false);
  });
});
