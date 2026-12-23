import { describe, expect, it } from "vitest";
import { LeaderboardStore, type KeyValueStorage } from "../../progression/leaderboard.ts";
import { RelayRoundRecorder, participatingProfileIds } from "./round-recorder.ts";
import { buildRelayResults } from "./results-data.ts";
import type { PassTheBananaSummary } from "./sim.ts";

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

function sum(playerCount = 2, score = 420, fitPoints = 420, over: Partial<PassTheBananaSummary> = {}): PassTheBananaSummary {
  return {
    difficulty: "toddler_easy",
    playerCount,
    totalTimeSec: 15.69,
    legsCompleted: playerCount === 1 ? 2 : playerCount,
    perfectHandoffs: 1,
    goodHandoffs: 0,
    assistedHandoffs: 0,
    score,
    fitPoints,
    completed: true,
    legSplitsSec: [],
    handoffs: [],
    ...over,
  };
}

describe("RL-3 single-record guard", () => {
  it("records exactly once across many round-over ticks", () => {
    const store = new LeaderboardStore(new Mem());
    const rec = new RelayRoundRecorder({ store });
    expect(rec.observe("round-over", sum(), true)?.active.recorded).toBe(true);
    for (let i = 0; i < 50; i++) expect(rec.observe("round-over", sum(), true)).toBeNull();
    expect(store.statsFor("p1").roundsPlayed).toBe(1);
    expect(store.statsFor("p2").roundsPlayed).toBe(1);
    expect(store.statsFor("p1").totalFitPoints).toBe(420);
    expect(store.statsFor("p1").bestScore["relay"]).toBe(420);
  });

  it("does not record outside round-over", () => {
    const store = new LeaderboardStore(new Mem());
    const rec = new RelayRoundRecorder({ store });
    for (const ph of ["calibrate", "countdown", "play", "paused", null] as const) expect(rec.observe(ph, sum(), true)).toBeNull();
    expect(store.statsFor("p1").roundsPlayed).toBe(0);
  });

  it("aborted relay records nothing; ?scene=results (no finished sim) records nothing", () => {
    const store = new LeaderboardStore(new Mem());
    const rec = new RelayRoundRecorder({ store });
    // aborted: Back mid-play, no round-over observed
    expect(rec.observe("play", null, false)).toBeNull();
    // ?scene=results: round-over without a sim/summary
    expect(rec.observe("round-over", null, false)).toBeNull();
    // round-over with an unfinished sim or incomplete summary
    expect(rec.observe("round-over", sum(), false)).toBeNull();
    expect(rec.observe("round-over", sum(2, 10, 10, { completed: false }), true)).toBeNull();
    expect(store.statsFor("p1").totalFitPoints).toBe(0);
    expect(rec.hasRecorded).toBe(false);
  });

  it("reset() / replay() re-arms the guard for a second relay", () => {
    const store = new LeaderboardStore(new Mem());
    const rec = new RelayRoundRecorder({ store });
    rec.observe("round-over", sum(), true);
    rec.reset();
    expect(rec.lastResult).toBeNull();
    expect(rec.hasRecorded).toBe(false);
    expect(rec.observe("round-over", sum(2, 300, 300), true)).not.toBeNull();
    expect(store.statsFor("p1").roundsPlayed).toBe(2);
    expect(store.statsFor("p2").roundsPlayed).toBe(2);
    expect(store.statsFor("p1").totalFitPoints).toBe(720);
  });
});

describe("RL-3 team recording for participating profiles", () => {
  it("1P records only the active profile", () => {
    const store = new LeaderboardStore(new Mem());
    store.setActivePlayer("p3");
    const r = new RelayRoundRecorder({ store }).observe("round-over", sum(1), true)!;
    expect(r.records.map((x) => x.playerId)).toEqual(["p3"]);
    expect(store.statsFor("p1").roundsPlayed).toBe(0);
    expect(store.statsFor("p3").totalFitPoints).toBe(420);
  });

  it("2P records the active profile and the next one, wrapping", () => {
    const store = new LeaderboardStore(new Mem());
    let r = new RelayRoundRecorder({ store }).observe("round-over", sum(2), true)!;
    expect(r.records.map((x) => x.playerId)).toEqual(["p1", "p2"]);
    store.setActivePlayer("p4");
    r = new RelayRoundRecorder({ store }).observe("round-over", sum(2), true)!;
    expect(r.records.map((x) => x.playerId)).toEqual(["p4", "p1"]);
    expect(r.active.playerId).toBe("p4");
  });

  it("4P awards every participating profile the team Fit Points and score with relay meta", () => {
    const store = new LeaderboardStore(new Mem());
    store.setActivePlayer("p2");
    const r = new RelayRoundRecorder({ store }).observe("round-over", sum(4, 500, 500, { goodHandoffs: 2 }), true)!;
    expect(r.records.map((x) => x.playerId)).toEqual(["p2", "p3", "p4", "p1"]);
    for (const id of ["p1", "p2", "p3", "p4"]) {
      expect(store.statsFor(id).totalFitPoints).toBe(500);
      expect(store.statsFor(id).roundsPlayed).toBe(1);
      expect(store.statsFor(id).bestScore["relay"]).toBe(500);
    }
  });

  it("never duplicates a single profile when there are fewer profiles than runners", () => {
    const view = {
      activePlayer: () => ({ id: "a" }),
      players: () => [{ id: "a" }, { id: "b" }],
    } as unknown as Pick<LeaderboardStore, "activePlayer" | "players">;
    expect(participatingProfileIds(view, 4)).toEqual(["a", "b"]);
    const dup = {
      activePlayer: () => ({ id: "a" }),
      players: () => [{ id: "a" }, { id: "a" }],
    } as unknown as Pick<LeaderboardStore, "activePlayer" | "players">;
    expect(participatingProfileIds(dup, 2)).toEqual(["a"]);
    const store = new LeaderboardStore(new Mem());
    const r = new RelayRoundRecorder({ store }).observe("round-over", sum(4), true)!;
    expect(new Set(r.records.map((x) => x.playerId)).size).toBe(r.records.length);
  });
});

describe("RL-3 results card data", () => {
  it("maps team stats to tiles", () => {
    const d = buildRelayResults(sum(2, 420, 420, { goodHandoffs: 1 }), null, null);
    expect(d.tiles.map((t) => t.value)).toEqual(["15.69s", "2/2", "2"]);
    expect(d.fitPoints).toBe(420);
    expect(d.rankedUp).toBe(false);
  });

  it("propagates isNewPersonalBest and rankedUp from the active record", () => {
    const store = new LeaderboardStore(new Mem());
    const rec = new RelayRoundRecorder({ store });
    const r1 = rec.observe("round-over", sum(2, 420, 200), true)!;
    const d1 = buildRelayResults(sum(2, 420, 200), r1, store);
    expect(d1.newPersonalBest).toBe(true);
    expect(d1.rankedUp).toBe(false);
    expect(d1.totalBefore).toBe(0);
    expect(d1.totalAfter).toBe(200);
    rec.reset();
    const r2 = rec.observe("round-over", sum(2, 300, 100), true)!;
    const d2 = buildRelayResults(sum(2, 300, 100), r2, store);
    expect(d2.newPersonalBest).toBe(false);
    expect(d2.rankedUp).toBe(true);
    expect(r2.active.newRank).toBe("rising_star");
    expect(d2.lifetimeTotal).toBe(300);
  });

  it("dev results scene (no record) shows stored lifetime total", () => {
    const store = new LeaderboardStore(new Mem());
    const d = buildRelayResults(null, null, store, 2);
    expect(d.totalAfter).toBe(0);
    expect(d.rankedUp).toBe(false);
    expect(d.newPersonalBest).toBe(false);
  });
});
