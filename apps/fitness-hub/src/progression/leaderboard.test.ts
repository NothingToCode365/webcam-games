import { describe, expect, it } from "vitest";
import { LeaderboardStore, STORAGE_KEY, TOP_SCORES_PER_GAME, type KeyValueStorage } from "./leaderboard.ts";

class Mem implements KeyValueStorage {
  m = new Map<string, string>();
  getItem(k: string) { return this.m.has(k) ? this.m.get(k)! : null; }
  setItem(k: string, v: string) { this.m.set(k, v); }
  removeItem(k: string) { this.m.delete(k); }
}
class Broken implements KeyValueStorage {
  getItem(): string | null { throw new Error("blocked"); }
  setItem(): void { throw new Error("blocked"); }
  removeItem(): void { throw new Error("blocked"); }
}

const round = (playerId: string, fitPoints: number, score = fitPoints, gameId: "obstacle-course" | "relay" = "obstacle-course") => ({
  playerId, gameId, difficulty: "toddler_easy", score, fitPoints,
});

describe("LeaderboardStore", () => {
  it("starts with four default profiles and Player 1 active", () => {
    const s = new LeaderboardStore(new Mem());
    expect(s.players().map((p) => p.name)).toEqual(["Player 1", "Player 2", "Player 3", "Player 4"]);
    expect(s.activePlayer().id).toBe("p1");
    expect(STORAGE_KEY).toBe("monkey_moves_v1");
  });

  it("persists across instances", () => {
    const mem = new Mem();
    const a = new LeaderboardStore(mem);
    a.recordRound(round("p1", 80));
    a.renamePlayer("p1", "Mia");
    const b = new LeaderboardStore(mem);
    expect(b.statsFor("p1").totalFitPoints).toBe(80);
    expect(b.getPlayer("p1")?.name).toBe("Mia");
  });

  it("recovers from corrupt JSON and wrong versions", () => {
    const mem = new Mem();
    mem.setItem(STORAGE_KEY, "{not json");
    const a = new LeaderboardStore(mem);
    expect(a.recoveredFromCorruption).toBe(true);
    expect(a.players()).toHaveLength(4);
    mem.setItem(STORAGE_KEY, JSON.stringify({ version: 99, players: [] }));
    expect(new LeaderboardStore(mem).recoveredFromCorruption).toBe(true);
    mem.setItem(STORAGE_KEY, JSON.stringify({ version: 1, players: [{ id: "p1", name: "A", avatar: 9 }], stats: { p1: { totalFitPoints: "x", bestScore: 3 } }, activePlayerId: "ghost" }));
    const c = new LeaderboardStore(mem);
    expect(c.statsFor("p1").totalFitPoints).toBe(0);
    expect(c.getPlayer("p1")?.avatar).toBe(1);
    expect(c.activePlayer().id).toBe("p1");
  });

  it("never throws when storage is unavailable or blocked", () => {
    expect(() => new LeaderboardStore(null).recordRound(round("p1", 10))).not.toThrow();
    const b = new LeaderboardStore(new Broken());
    expect(() => b.recordRound(round("p1", 10))).not.toThrow();
    expect(b.statsFor("p1").totalFitPoints).toBe(10);
    expect(() => b.reset()).not.toThrow();
  });

  it("records rounds: totals, rank-up, personal best", () => {
    const s = new LeaderboardStore(new Mem());
    const r1 = s.recordRound(round("p1", 100, 50));
    expect(r1).toMatchObject({ previousRank: "rookie", newRank: "rookie", rankedUp: false, isNewPersonalBest: true, totalFitPoints: 100 });
    const r2 = s.recordRound(round("p1", 100, 40));
    expect(r2.isNewPersonalBest).toBe(false);
    const r3 = s.recordRound(round("p1", 60, 90));
    expect(r3.isNewPersonalBest).toBe(true);
    expect(r3.rankedUp).toBe(true);
    expect(r3.previousRank).toBe("rookie");
    expect(r3.newRank).toBe("rising_star");
    expect(r3.previousTotalFitPoints).toBe(200);
    expect(r3.totalFitPoints).toBe(260);
    const st = s.statsFor("p1");
    expect(st.rank).toBe("rising_star");
    expect(st.bestScore["obstacle-course"]).toBe(90);
    expect(st.roundsPlayed).toBe(3);
  });

  it("ignores negative or invalid fit points and unknown players fall back to active", () => {
    const s = new LeaderboardStore(new Mem());
    s.setActivePlayer("p2");
    s.recordRound(round("p2", -20));
    expect(s.statsFor("p2").totalFitPoints).toBe(0);
    const r = s.recordRound(round("nobody", 30));
    expect(r.playerId).toBe("p2");
  });

  it("caps top scores per game at 10, best first", () => {
    const s = new LeaderboardStore(new Mem());
    for (let i = 1; i <= 15; i++) s.recordRound(round("p1", 10, i * 10));
    const top = s.statsFor("p1").topScores["obstacle-course"]!;
    expect(top).toHaveLength(TOP_SCORES_PER_GAME);
    expect(top[0]!.score).toBe(150);
    expect(top[9]!.score).toBe(60);
  });

  it("tracks bests per game separately", () => {
    const s = new LeaderboardStore(new Mem());
    s.recordRound(round("p1", 10, 100, "obstacle-course"));
    s.recordRound(round("p1", 10, 300, "relay"));
    const st = s.statsFor("p1");
    expect(st.bestScore["obstacle-course"]).toBe(100);
    expect(st.bestScore.relay).toBe(300);
    expect(s.topScoresForGame("relay")[0]!.entry.score).toBe(300);
  });

  it("sorts standings by total Fit Points, ties keep profile order", () => {
    const s = new LeaderboardStore(new Mem());
    s.recordRound(round("p2", 300));
    s.recordRound(round("p3", 100));
    s.recordRound(round("p1", 100));
    const rows = s.standings();
    expect(rows.map((r) => r.player.id)).toEqual(["p2", "p1", "p3", "p4"]);
    expect(rows.map((r) => r.position)).toEqual([1, 2, 3, 4]);
    expect(rows[0]!.rank).toBe("rising_star");
    expect(rows.find((r) => r.player.id === "p1")!.isActive).toBe(true);
  });

  it("player management: active cycling, add, rename, avatars, preset names", () => {
    const s = new LeaderboardStore(new Mem());
    expect(s.cycleActivePlayer().id).toBe("p2");
    expect(s.cycleActivePlayer(-1).id).toBe("p1");
    expect(s.setActivePlayer("nope")).toBe(false);
    const p = s.addPlayer("Cousin")!;
    expect(s.players()).toHaveLength(5);
    expect(s.renamePlayer(p.id, "  Sam  ")).toBe(true);
    expect(s.getPlayer(p.id)?.name).toBe("Sam");
    s.renamePlayer(p.id, "A very long family name indeed");
    expect(s.getPlayer(p.id)!.name.length).toBeLessThanOrEqual(12);
    expect(s.cycleAvatar(p.id)).toBe(((p.avatar % 4) + 1));
    s.cycleName("p1");
    expect(s.getPlayer("p1")?.name).toBe("Player 2");
    for (let i = 0; i < 10; i++) s.addPlayer("X");
    expect(s.players().length).toBeLessThanOrEqual(8);
  });

  it("reset clears everything", () => {
    const mem = new Mem();
    const s = new LeaderboardStore(mem);
    s.recordRound(round("p1", 500));
    s.reset();
    expect(s.statsFor("p1").totalFitPoints).toBe(0);
    expect(mem.getItem(STORAGE_KEY)).toBeNull();
  });
});
