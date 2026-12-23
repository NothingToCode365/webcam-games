import { describe, expect, it } from "vitest";
import type { HurdleInputState } from "../../motion/hurdle-input.ts";
import { PassTheBananaSim, burstMultiplier, computeFitPoints, type PassTheBananaEvent, type RelayInput } from "./sim.ts";
import type { RelaySlot } from "./tunables.ts";

const run = (speed01: number): HurdleInputState => ({ speed01, cadenceHz: 3 * speed01, justJumped: false, airborne: false, tracked: true, source: "pose" });

interface DriveOpts {
  speeds?: Partial<Record<RelaySlot, number>>;
  /** seconds after handoff_ready before a keyboard pass; null = never (auto-assist). */
  passAfterS?: number | null;
  maxS?: number;
}

function drive(sim: PassTheBananaSim, o: DriveOpts = {}) {
  const events: PassTheBananaEvent[] = [];
  const dt = 1 / 60;
  let t = 0;
  let readyAt: number | null = null;
  const runnersSeen: RelaySlot[] = [];
  while (!sim.isOver && t < (o.maxS ?? 600)) {
    const st = sim.state();
    if (st.phase === "handoff" && readyAt === null) readyAt = t;
    if (st.phase !== "handoff") readyAt = null;
    const pass = st.phase === "handoff" && o.passAfterS !== null && readyAt !== null && t - readyAt >= (o.passAfterS ?? 0.3);
    const runners: RelayInput["runners"] = {};
    for (const s of sim.slots) runners[s] = run(o.speeds?.[s] ?? 1);
    for (const e of sim.step(dt, { runners, keyboardPass: pass })) {
      events.push(e);
      if (e.type === "leg_started") runnersSeen.push(e.runner);
    }
    t += dt;
  }
  return { events, runnersSeen };
}

describe("PassTheBananaSim", () => {
  it("2P: active runner switches P1 -> P2 and legs alternate", () => {
    const sim = new PassTheBananaSim({ playerCount: 2 });
    expect(sim.totalLegs).toBe(2);
    const { events } = drive(sim, { passAfterS: 0.3 });
    const starts = events.filter((e) => e.type === "leg_started").map((e) => (e as { runner: string }).runner);
    expect(starts).toEqual(["p2"]);
    const ready = events.find((e) => e.type === "handoff_ready") as { from: string; to: string };
    expect([ready.from, ready.to]).toEqual(["p1", "p2"]);
  });

  it("4P cycles p1..p4; 1P solo runs two legs", () => {
    const four = new PassTheBananaSim({ playerCount: 4 });
    const r4 = drive(four, { passAfterS: 0.2 });
    expect(r4.runnersSeen).toEqual(["p2", "p3", "p4"]);
    expect(four.summary().legsCompleted).toBe(4);
    const solo = new PassTheBananaSim({ playerCount: 1 });
    const rs = drive(solo, { passAfterS: 0.2 });
    expect(rs.runnersSeen).toEqual(["p1"]);
    expect(solo.summary().legsCompleted).toBe(2);
  });

  it("only the active runner's cadence drives leg progress", () => {
    const a = new PassTheBananaSim({ playerCount: 2 });
    const b = new PassTheBananaSim({ playerCount: 2 });
    for (let i = 0; i < 120; i++) {
      a.step(1 / 60, { runners: { p1: run(0.5), p2: run(0) } });
      b.step(1 / 60, { runners: { p1: run(0.5), p2: run(1) } });
    }
    expect(a.state().legDistanceM).toBeCloseTo(b.state().legDistanceM, 6);
    const c = new PassTheBananaSim({ playerCount: 2 });
    for (let i = 0; i < 120; i++) c.step(1 / 60, { runners: { p1: run(0), p2: run(1) } });
    expect(c.state().legDistanceM).toBeLessThan(a.state().legDistanceM);
  });

  it("toddler floor creep keeps moving when nobody runs; family creeps slower", () => {
    const t = new PassTheBananaSim({ difficulty: "toddler_easy" });
    const f = new PassTheBananaSim({ difficulty: "family_standard" });
    for (let i = 0; i < 60; i++) {
      t.step(1 / 60, { runners: {} });
      f.step(1 / 60, { runners: {} });
    }
    expect(t.state().legDistanceM).toBeCloseTo(2.2, 1);
    expect(f.state().legDistanceM).toBeCloseTo(0.6, 1);
  });

  it("emits approaching_handoff, handoff_ready, final_stretch and relay_finished in order", () => {
    const sim = new PassTheBananaSim({ playerCount: 2 });
    const { events } = drive(sim, { passAfterS: 0.3 });
    expect(events.map((e) => e.type)).toEqual(["approaching_handoff", "handoff_ready", "handoff_completed", "leg_started", "final_stretch", "relay_finished"]);
    const done = events.find((e) => e.type === "handoff_completed") as { tier: string; trigger: string };
    expect(done.tier).toBe("perfect");
    expect(done.trigger).toBe("keyboard");
  });

  it("crisp handoff gives a speed burst on the next leg; assisted gives none", () => {
    const dist = (passAfterS: number | null) => {
      const sim = new PassTheBananaSim({ difficulty: "family_standard", playerCount: 2 });
      const dt = 1 / 60;
      let readyAt: number | null = null;
      let t = 0;
      while (sim.state().phase !== "handoff" && t < 100) {
        sim.step(dt, { runners: { p1: run(0.6), p2: run(0.6) } });
        t += dt;
      }
      readyAt = t;
      while (sim.state().phase === "handoff") {
        const pass = passAfterS !== null && t - readyAt >= passAfterS;
        sim.step(dt, { runners: {}, keyboardPass: pass });
        t += dt;
      }
      const start = sim.state().legDistanceM;
      for (let i = 0; i < 30; i++) sim.step(dt, { runners: { p2: run(0.6) } });
      return sim.state().legDistanceM - start;
    };
    const perfect = dist(0.2);
    const good = dist(2.0);
    const assisted = dist(null);
    expect(perfect).toBeGreaterThan(good);
    expect(good).toBeGreaterThan(assisted);
    expect(burstMultiplier("perfect", "family_standard")).toBe(1.3);
    expect(burstMultiplier("assisted", "toddler_easy")).toBe(1);
  });

  it("auto-assist never stalls: relay completes with no passes at all", () => {
    const sim = new PassTheBananaSim({ playerCount: 3 });
    const { events } = drive(sim, { passAfterS: null });
    expect(sim.isOver).toBe(true);
    const s = sim.summary();
    expect(s.completed).toBe(true);
    expect(s.assistedHandoffs).toBe(2);
    expect(events.at(-1)!.type).toBe("relay_finished");
  });

  it("handoff time does not count toward the relay timer", () => {
    const sim = new PassTheBananaSim({ playerCount: 2 });
    const dt = 1 / 60;
    while (sim.state().phase !== "handoff") sim.step(dt, { runners: { p1: run(1) } });
    const atReady = sim.state().elapsedSec;
    for (let i = 0; i < 180; i++) sim.step(dt, { runners: {} });
    expect(sim.state().phase).toBe("handoff");
    expect(sim.state().elapsedSec).toBeCloseTo(atReady, 6);
    expect(sim.state().handoffElapsedSec).toBeCloseTo(3, 1);
  });

  it("summary and Fit Points follow Designer's formula", () => {
    const sim = new PassTheBananaSim({ difficulty: "toddler_easy", playerCount: 2 });
    drive(sim, { passAfterS: 0.3 });
    const s = sim.summary();
    expect(s.legsCompleted).toBe(2);
    expect(s.perfectHandoffs).toBe(1);
    expect(s.playerCount).toBe(2);
    expect(s.completed).toBe(true);
    expect(s.legSplitsSec).toHaveLength(2);
    const expected = computeFitPoints({ difficulty: "toddler_easy", playerCount: 2, totalTimeSec: s.totalTimeSec, smoothHandoffs: 1, completed: true });
    expect(s.fitPoints).toBe(expected);
    expect(s.score).toBe(s.fitPoints);
    // 2 players: base 240 + time bonus + 35 smooth handoff
    const bonus = Math.max(0, Math.round((28 - s.totalTimeSec) * 12));
    expect(s.fitPoints).toBe(240 + bonus + 35);
    expect(computeFitPoints({ difficulty: "toddler_easy", playerCount: 1, totalTimeSec: 999, smoothHandoffs: 0, completed: true })).toBe(120);
    expect(computeFitPoints({ difficulty: "family_standard", playerCount: 1, totalTimeSec: 999, smoothHandoffs: 0, completed: true })).toBe(120);
    expect(computeFitPoints({ difficulty: "family_standard", playerCount: 2, totalTimeSec: 20, smoothHandoffs: 1, cleanDodges: 2, lungePadHits: 1, completed: true })).toBe(240 + 96 + 30 + 20 + 35);
  });
});
