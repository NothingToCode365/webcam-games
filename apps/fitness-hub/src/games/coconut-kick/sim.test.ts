import { describe, expect, it } from "vitest";
import { CoconutKickSim, type CoconutKickEvent } from "./sim.ts";

const DT = 1 / 60;
const kick = (aimDir = 0, power01 = 0.6) => ({ kick: { justKicked: true, aimDir, power01, foot: "right" as const, limb: null, tracked: true, source: "keyboard" as const } });
const idle = { kick: null };

function run(sim: CoconutKickSim, seconds: number, onStep?: (t: number) => ReturnType<typeof kick> | typeof idle): CoconutKickEvent[] {
  const ev: CoconutKickEvent[] = [];
  for (let t = 0; t < seconds - 1e-9; t += DT) ev.push(...sim.step(DT, onStep ? onStep(t) : idle));
  return ev;
}

function waitReady(sim: CoconutKickSim): CoconutKickEvent[] {
  const ev: CoconutKickEvent[] = [];
  for (let i = 0; i < 120; i++) {
    ev.push(...sim.step(DT, idle));
    if (sim.ballsState().some((b) => b.phase === "strike_zone")) break;
  }
  return ev;
}

/** Aim (aimDir) that points from a tee at x. */
function aimAt(teeX: number, teeY: number, x: number, y: number, maxDeg = 62): number {
  const deg = (Math.atan2(x - teeX, teeY - y) * 180) / Math.PI;
  return Math.max(-1, Math.min(1, deg / maxDeg));
}

describe("KB-1 ball lifecycle", () => {
  it("tees up to max_active_balls, rolls in, then becomes kickable (ball_ready)", () => {
    const sim = new CoconutKickSim({ seed: 3 });
    expect(sim.ballsState().length).toBe(2);
    expect(sim.ballsState().every((b) => b.phase === "rolling")).toBe(true);
    const ev = waitReady(sim);
    expect(ev.some((e) => e.type === "ball_ready")).toBe(true);
    expect(sim.ballsState().filter((b) => b.phase === "strike_zone").length).toBe(2);
  });

  it("a kick with no kickable ball does nothing harmful, and kicking launches then tees a fresh ball", () => {
    const sim = new CoconutKickSim({ seed: 3 });
    const early = sim.step(DT, kick());
    expect(early.some((e) => e.type === "kick_launched")).toBe(false);
    expect(sim.isOver).toBe(false);
    waitReady(sim);
    const ids = sim.ballsState().map((b) => b.id);
    const ev = sim.step(DT, kick(0));
    const launched = ev.find((e) => e.type === "kick_launched");
    expect(launched).toBeTruthy();
    const after = run(sim, 1.2);
    const all = [...ev, ...after];
    expect(all.some((e) => e.type === "target_hit" || e.type === "kick_miss")).toBe(true);
    const nowIds = sim.ballsState().map((b) => b.id);
    expect(nowIds.some((id) => !ids.includes(id))).toBe(true);
    expect(sim.ballsState().filter((b) => b.phase !== "kicked_in_flight").length).toBe(2);
    expect(sim.isOver).toBe(false);
  });

  it("a missed kick resets cleanly without ending the round", () => {
    const sim = new CoconutKickSim({ seed: 5, difficulty: "family_standard" });
    sim.setTargetsForTest([{ type: "standard", x: 960, y: 380 }]);
    waitReady(sim);
    // kick hard to the far side, away from the only target
    const tee = sim.ballsState().find((b) => b.phase === "strike_zone")!;
    const aim = tee.teeX < 960 ? -1 : 1;
    const ev = [ ...sim.step(DT, kick(aim)), ...run(sim, 1.0)];
    expect(ev.some((e) => e.type === "kick_miss")).toBe(true);
    expect(sim.isOver).toBe(false);
    expect(sim.ballsState().some((b) => b.phase === "strike_zone" || b.phase === "rolling")).toBe(true);
    expect(sim.summary(false).score).toBe(0);
  });

  it("flight reports depth 0 -> 1 and a parabolic arc", () => {
    const sim = new CoconutKickSim({ seed: 3 });
    waitReady(sim);
    sim.step(DT, kick(0, 1));
    const depths: number[] = [];
    const heights: number[] = [];
    for (let i = 0; i < 60; i++) {
      sim.step(DT, idle);
      const f = sim.ballsState().find((b) => b.phase === "kicked_in_flight");
      if (!f) break;
      depths.push(f.depth);
      heights.push(f.heightY);
    }
    expect(depths.length).toBeGreaterThan(10);
    expect(depths[0]!).toBeLessThan(0.2);
    expect(Math.max(...heights)).toBeGreaterThan(50);
    expect(heights[heights.length - 1]!).toBeLessThan(Math.max(...heights));
  });
});

describe("KB-1 aim assist", () => {
  function shoot(difficulty: "toddler_easy" | "family_standard", offsetDeg: number) {
    const sim = new CoconutKickSim({ seed: 7, difficulty });
    waitReady(sim);
    const tee = sim.ballsState().filter((b) => b.phase === "strike_zone").sort((a, b) => b.teeX - a.teeX)[0]!;
    const tx = tee.teeX + 150;
    sim.setTargetsForTest([{ type: "standard", x: tx, y: 380 }]);
    const direct = aimAt(tee.teeX, tee.teeY, tx, 380);
    const aim = direct + offsetDeg / 62;
    const ev = [...sim.step(DT, kick(aim)), ...run(sim, 1.0)];
    return { ev, sim };
  }

  it("toddler: a kick ~25 degrees off (inside the 38 degree cone) is assisted onto the target", () => {
    const { ev } = shoot("toddler_easy", 25);
    const l = ev.find((e) => e.type === "kick_launched");
    expect(l && l.type === "kick_launched" && l.aimAssisted).toBe(true);
    expect(ev.some((e) => e.type === "target_hit")).toBe(true);
  });

  it("family standard: the same 30 degree miss is outside the 24 degree cone and misses", () => {
    const { ev } = shoot("family_standard", 30);
    const l = ev.find((e) => e.type === "kick_launched");
    expect(l && l.type === "kick_launched" && l.aimAssisted).toBe(false);
    expect(ev.some((e) => e.type === "kick_miss")).toBe(true);
  });

  it("a wide off-angle kick misses cleanly on toddler too", () => {
    const { ev } = shoot("toddler_easy", -55);
    expect(ev.some((e) => e.type === "target_hit")).toBe(false);
    expect(ev.some((e) => e.type === "kick_miss")).toBe(true);
  });
});

describe("KB-1 scoring", () => {
  function hitTarget(sim: CoconutKickSim, type: "standard" | "moving" | "gold_bonus", x: number, y: number) {
    waitReady(sim);
    sim.setTargetsForTest([{ type, x, y }]);
    const tee = sim.ballsState().find((b) => b.phase === "strike_zone")!;
    const aim = aimAt(tee.teeX, tee.teeY, x, y);
    return [...sim.step(DT, kick(aim)), ...run(sim, 1.0)];
  }

  it("combo window (3.8 s) without a hit resets the streak", () => {
    const sim = new CoconutKickSim({ seed: 11, difficulty: "toddler_easy" });
    hitTarget(sim, "standard", 900, 380);
    expect(sim.state().streak).toBe(1);
    const ev = run(sim, 4.0);
    expect(ev.some((e) => e.type === "streak_reset")).toBe(true);
    expect(sim.state().streak).toBe(0);
  });

  it("finale: gold bonus target appears and balls are golden", () => {
    const sim = new CoconutKickSim({ seed: 6 });
    const ev = run(sim, 48.5);
    expect(ev.some((e) => e.type === "finale_started")).toBe(true);
    expect(sim.targetsState().some((t) => t.type === "gold_bonus")).toBe(true);
    run(sim, 1.5);
    expect(sim.ballsState().filter((b) => b.phase !== "kicked_in_flight").every((b) => b.golden)).toBe(true);
  });

  it("standard target scores 5, streak builds multiplier and milestone, miss resets streak", () => {
    const sim = new CoconutKickSim({ seed: 11, difficulty: "toddler_easy" });
    const hits: { points: number; mult: number; golden: boolean; streak: number }[] = [];
    let milestone = false;
    for (let i = 0; i < 2; i++) {
      const ev = hitTarget(sim, "standard", 900, 380);
      const h = ev.find((e) => e.type === "target_hit");
      expect(h).toBeTruthy();
      if (h && h.type === "target_hit") {
        hits.push({ points: h.points, mult: h.multiplier, golden: h.isGolden, streak: h.streak });
      }
      if (ev.some((e) => e.type === "streak_milestone")) milestone = true;
      run(sim, 0.3);
    }
    expect(hits.length).toBe(2);
    expect(hits[0]).toMatchObject({ points: hits[0]!.golden ? 10 : 5, streak: 1 });
    expect(hits[1]!.streak).toBe(2);
    expect(hits[1]!.mult).toBeCloseTo(1.5 * (hits[1]!.golden ? 2 : 1), 5);
    expect(hits[1]!.points).toBe(Math.round(5 * hits[1]!.mult));
    expect(sim.state().streak).toBe(2);
    expect(milestone).toBe(true);
    // miss resets
    waitReady(sim);
    // no targets at all: any kick misses and resets the streak
    sim.setTargetsForTest([]);
    const ev = [...sim.step(DT, kick(0)), ...run(sim, 1)];
    expect(ev.some((e) => e.type === "kick_miss")).toBe(true);
    expect(ev.some((e) => e.type === "streak_reset")).toBe(true);
    expect(sim.state().streak).toBe(0);
    expect(sim.summary(false).bestStreak).toBe(2);
  });

  it("moving target is worth 10 and gold bonus target 50", () => {
    const sim = new CoconutKickSim({ seed: 2, difficulty: "toddler_easy" });
    const ev = hitTarget(sim, "moving", 960, 340);
    const h = ev.find((e) => e.type === "target_hit");
    expect(h && h.type === "target_hit" && h.basePoints).toBe(10);
    const sim2 = new CoconutKickSim({ seed: 2, difficulty: "toddler_easy" });
    const ev2 = hitTarget(sim2, "gold_bonus", 960, 310);
    const h2 = ev2.find((e) => e.type === "target_hit");
    expect(h2 && h2.type === "target_hit" && h2.basePoints).toBe(50);
    expect(sim2.summary(false).bonusTargetCleared).toBe(true);
  });

  it("golden ball doubles points", () => {
    const sim = new CoconutKickSim({ seed: 2 });
    waitReady(sim);
    // find a golden ball or skip check by forcing via finale
    run(sim, 49);
    expect(sim.state().finale).toBe(true);
    const ev = hitTarget(sim, "standard", 960, 380);
    const h = ev.find((e) => e.type === "target_hit");
    expect(h && h.type === "target_hit" && h.isGolden).toBe(true);
    expect(h && h.type === "target_hit" && h.points).toBe(10);
  });
});

describe("KB-1 round completion", () => {
  it("determinism: same seed gives same targets", () => {
    const a = new CoconutKickSim({ seed: 42 });
    const b = new CoconutKickSim({ seed: 42 });
    run(a, 5);
    run(b, 5);
    expect(a.targetsState()).toEqual(b.targetsState());
  });

  it("round ends at 60 s with round_over and a summary with fit points", () => {
    const sim = new CoconutKickSim({ seed: 9, difficulty: "toddler_easy" });
    let t = 0;
    const ev: CoconutKickEvent[] = [];
    while (!sim.isOver && t < 70) {
      const doKick = Math.round(t / DT) % 50 === 0;
      ev.push(...sim.step(DT, doKick ? kick(((Math.round(t) % 3) - 1) * 0.5) : idle));
      t += DT;
    }
    const over = ev.filter((e) => e.type === "round_over");
    expect(over.length).toBe(1);
    expect(sim.state().elapsedSec).toBeCloseTo(60, 3);
    const s = sim.summary();
    expect(s.completed).toBe(true);
    expect(s.kicksAttempted).toBeGreaterThan(0);
    expect(s.kicksLanded).toBeLessThanOrEqual(s.kicksAttempted);
    expect(s.bestStreak).toBeGreaterThanOrEqual(0);
    expect(s.fitPoints).toBe(25 + Math.floor(s.score / 5) + s.kicksLanded + (s.bonusTargetCleared ? 20 : 0));
    const ro = over[0]!;
    expect(ro.type === "round_over" && ro.summary).toEqual(s);
    expect(sim.step(DT, kick())).toEqual([]);
  });

  it("targets stay populated through respawns", () => {
    const sim = new CoconutKickSim({ seed: 4, difficulty: "family_standard" });
    run(sim, 3);
    expect(sim.targetsState().length).toBe(4);
  });
});
