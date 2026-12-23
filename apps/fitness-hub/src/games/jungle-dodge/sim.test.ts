import { describe, expect, it } from "vitest";
import type { DodgeState } from "../../tracking/dodge.ts";
import type { LaneIndex } from "../../tracking/lanes.ts";
import { JungleDodgeSim, type JungleDodgeEvent } from "./sim.ts";
import { planRound, type ObstaclePlan } from "./spawn.ts";
import { parseTunables, type Difficulty } from "./tunables.ts";
import raw from "./tunables.json" with { type: "json" };

const LANE_X = [-1, 0, 1];
function ds(lane: LaneIndex, crouching = false, nx = LANE_X[lane]!, tracked = true): DodgeState {
  return { lane, crouching, crouchRatio: crouching ? 0.5 : 0, normalizedX: nx, tracked, source: "pose" };
}

function perfect(o: ObstaclePlan): DodgeState {
  if (o.kind === "crouch_gate") return ds(1, true);
  if (o.kind === "split_gate_left_open") return ds(0);
  if (o.kind === "split_gate_right_open") return ds(2);
  const open = ([0, 1, 2] as LaneIndex[]).find((l) => !o.blockedLanes.includes(l))!;
  return ds(open);
}

function worst(o: ObstaclePlan): DodgeState {
  if (o.kind === "crouch_gate") return ds(1, false);
  if (o.kind === "split_gate_left_open") return ds(2);
  if (o.kind === "split_gate_right_open") return ds(0);
  return ds(o.blockedLanes[0]!);
}

type Policy = (o: ObstaclePlan, t: number, sim: JungleDodgeSim) => DodgeState;

/** The earliest obstacle that has not been resolved yet (the one the player is dealing with). */
function target(sim: JungleDodgeSim): ObstaclePlan {
  const live = sim.state().obstacles;
  const pending = sim.plan.find((p) => {
    const o = live.find((x) => x.id === p.id);
    if (o) return o.result === null;
    return p.spawnAtMs > sim.state().elapsedMs;
  });
  return pending ?? sim.plan[sim.plan.length - 1]!;
}

interface RunResult {
  events: JungleDodgeEvent[];
  /** result of each obstacle id */
  results: Map<number, string>;
}

function run(sim: JungleDodgeSim, policy: Policy, untilMs = 61_000, dt = 16): RunResult {
  const events: JungleDodgeEvent[] = [];
  sim.on((e) => events.push(e));
  const results = new Map<number, string>();
  let t = 0;
  while (t < untilMs && !sim.state().over) {
    sim.step(dt, policy(target(sim), t, sim));
    t += dt;
    for (const o of sim.state().obstacles) if (o.result) results.set(o.id, o.result);
    for (const e of events) {
      if (e.type === "obstacle_cleared") results.set(e.obstacle.id, "clean");
      if (e.type === "obstacle_hit") results.set(e.obstacle.id, "bonk");
      if (e.type === "obstacle_graced") results.set(e.obstacle.id, "grace");
    }
  }
  return { events, results };
}

const follow = (f: (o: ObstaclePlan) => DodgeState): Policy => (o) => f(o);

function seedsWith(difficulty: Difficulty, pred: (p: ObstaclePlan) => boolean, n = 60): number[] {
  const out: number[] = [];
  for (let s = 1; s <= 300 && out.length < n; s++) if (planRound({ difficulty, seed: s }).some(pred)) out.push(s);
  return out;
}

describe("JungleDodgeSim judging", () => {
  it("overhead crouch gate: cleared when crouching in any lane, hit when standing", () => {
    for (const lane of [0, 1, 2] as LaneIndex[]) {
      for (const seed of seedsWith("toddler_easy", (p) => p.kind === "crouch_gate", 10)) {
        const ok = new JungleDodgeSim({ seed });
        const r1 = run(ok, (o) => (o.kind === "crouch_gate" ? ds(lane, true) : perfect(o)));
        const bad = new JungleDodgeSim({ seed });
        const r2 = run(bad, (o) => (o.kind === "crouch_gate" ? ds(lane, false) : perfect(o)));
        for (const p of ok.plan.filter((p) => p.kind === "crouch_gate")) {
          expect(r1.results.get(p.id)).toBe("clean");
          expect(r2.results.get(p.id)).toBe("bonk");
        }
      }
    }
  });

  it("lane barriers: cleared from an open lane, hit in a blocked lane", () => {
    for (const seed of seedsWith("family_standard", (p) => p.kind.startsWith("low_barrier"), 20)) {
      const ok = new JungleDodgeSim({ seed, difficulty: "family_standard" });
      const r1 = run(ok, follow(perfect));
      const bad = new JungleDodgeSim({ seed, difficulty: "family_standard" });
      const r2 = run(bad, follow(worst));
      // Obstacles arriving in the last ~0.6 s are cut off by the round timer before their window closes.
      for (const p of ok.plan.filter((p) => p.kind.startsWith("low_barrier") && p.arriveAtMs < 59_000)) {
        expect(r1.results.get(p.id)).toBe("clean");
        expect(r2.results.get(p.id)).toBe("bonk");
      }
    }
  });

  it("split gates: left_open clears left of centre (even from the centre lane), hits right of centre", () => {
    for (const seed of seedsWith("family_standard", (p) => p.kind === "split_gate_left_open", 10)) {
      const a = new JungleDodgeSim({ seed, difficulty: "family_standard" });
      const ra = run(a, (o) => (o.kind === "split_gate_left_open" ? ds(1, false, -0.1) : perfect(o)));
      const b = new JungleDodgeSim({ seed, difficulty: "family_standard" });
      const rb = run(b, (o) => (o.kind === "split_gate_left_open" ? ds(1, false, 0.2) : perfect(o)));
      for (const p of a.plan.filter((p) => p.kind === "split_gate_left_open")) {
        expect(ra.results.get(p.id)).toBe("clean");
        expect(rb.results.get(p.id)).toBe("bonk");
      }
    }
    for (const seed of seedsWith("family_standard", (p) => p.kind === "split_gate_right_open", 10)) {
      const a = new JungleDodgeSim({ seed, difficulty: "family_standard" });
      const ra = run(a, (o) => (o.kind === "split_gate_right_open" ? ds(1, false, 0.1) : perfect(o)));
      for (const p of a.plan.filter((p) => p.kind === "split_gate_right_open")) expect(ra.results.get(p.id)).toBe("clean");
    }
  });

  it("perfect play clears every obstacle with no hits", () => {
    for (const difficulty of ["toddler_easy", "family_standard"] as Difficulty[]) {
      for (let seed = 1; seed <= 30; seed++) {
        const sim = new JungleDodgeSim({ seed, difficulty });
        run(sim, follow(perfect));
        const s = sim.summary();
        expect(s.hitCount).toBe(0);
        expect(s.clearedCount).toBe(sim.plan.length);
      }
    }
  });

  it("judge window grace: a brief crouch inside the window (y 920..990) counts", () => {
    const seed = seedsWith("toddler_easy", (p) => p.kind === "crouch_gate", 1)[0]!;
    const sim = new JungleDodgeSim({ seed });
    const gate = sim.plan.find((p) => p.kind === "crouch_gate")!;
    let crouched = false;
    const r = run(sim, (o, _t, s) => {
      if (o.id !== gate.id) return perfect(o);
      const live = s.state().obstacles.find((x) => x.id === gate.id);
      if (!crouched && live && live.baselineY >= 930 && live.baselineY <= 985) {
        crouched = true;
        return ds(1, true);
      }
      return ds(1, false);
    });
    expect(crouched).toBe(true);
    expect(r.results.get(gate.id)).toBe("clean");
  });

  it("untracked player is not bonked while inside the normal window; judged only after extra grace", () => {
    const sim = new JungleDodgeSim({ seed: 1 });
    const first = sim.plan[0]!;
    const speed = first.speedPxS;
    const msPerPx = 1000 / speed;
    let t = 0;
    while (t < first.arriveAtMs + 40 * msPerPx + 50) {
      sim.step(16, ds(worst(first).lane, false, worst(first).normalizedX, false));
      t += 16;
    }
    expect(sim.summary().judgedCount).toBe(0);
    while (t < first.arriveAtMs + 40 * msPerPx + 600 + 200) {
      sim.step(16, ds(worst(first).lane, false, worst(first).normalizedX, false));
      t += 16;
    }
    expect(sim.summary().hitCount).toBe(1);
  });

  it("post-bonk invulnerability (1200 ms): a miss inside it is graced, not a second bonk", () => {
    // Custom tunables with tight gaps so two obstacles can be judged within 1200 ms.
    const t = structuredClone(raw) as any;
    t.spawn_cadence.difficulties.family_standard.min_gap_s = 0.5;
    t.spawn_cadence.difficulties.family_standard.gap_between_obstacles_s = { start: 0.6, end: 0.6 };
    const tun = parseTunables(t);
    let checked = false;
    for (let seed = 1; seed <= 50 && !checked; seed++) {
      const sim = new JungleDodgeSim({ seed, difficulty: "family_standard", tunables: tun, reach: { reactionMs: 0, laneStepMs: 0, crouchEnterMs: 0, standUpMs: 0 } });
      const close = sim.plan.some((p, i) => i > 0 && p.arriveAtMs - sim.plan[i - 1]!.arriveAtMs < 1100);
      if (!close) continue;
      const r = run(sim, follow(worst));
      const graced = [...r.results.values()].filter((v) => v === "grace").length;
      expect(sim.summary().hitCount).toBeGreaterThan(0);
      expect(graced).toBeGreaterThan(0);
      expect(sim.summary().gracedCount).toBe(graced);
      checked = true;
    }
    expect(checked).toBe(true);
  });
});

describe("JungleDodgeSim scoring and flow", () => {
  it("streak grows; +10 plus 5 per 5-streak capped at 20; milestone every 5", () => {
    const sim = new JungleDodgeSim({ seed: 4, difficulty: "family_standard" });
    const { events } = run(sim, follow(perfect));
    const cleared = events.filter((e) => e.type === "obstacle_cleared") as Extract<JungleDodgeEvent, { type: "obstacle_cleared" }>[];
    expect(cleared.length).toBeGreaterThanOrEqual(10);
    cleared.forEach((e, i) => {
      const streak = i + 1;
      expect(e.streak).toBe(streak);
      expect(e.points).toBe(10 + Math.min(20, 5 * Math.floor(streak / 5)));
    });
    const milestones = events.filter((e) => e.type === "streak_milestone") as Extract<JungleDodgeEvent, { type: "streak_milestone" }>[];
    expect(milestones.map((m) => m.streak)).toEqual(cleared.map((_, i) => i + 1).filter((n) => n % 5 === 0));
    expect(sim.state().score).toBe(cleared.reduce((s, e) => s + e.points, 0));
    expect(sim.state().maxStreak).toBe(cleared.length);
  });

  it("bonk resets the streak, scores 0, never ends the round", () => {
    const sim = new JungleDodgeSim({ seed: 3, difficulty: "family_standard" });
    const policy: Policy = (o) => (o.id <= 3 ? perfect(o) : worst(o));
    const { events } = run(sim, policy);
    const seq = events.filter((e) => e.type === "obstacle_cleared" || e.type === "obstacle_hit");
    expect(seq.slice(0, 3).every((e) => e.type === "obstacle_cleared")).toBe(true);
    expect(seq[3]!.type).toBe("obstacle_hit");
    const afterHit = events.indexOf(seq[3]!);
    const later = events.slice(afterHit + 1).find((e) => e.type === "obstacle_cleared") as Extract<JungleDodgeEvent, { type: "obstacle_cleared" }> | undefined;
    // worst() only fails; so streak stays 0
    expect(later).toBeUndefined();
    expect(sim.state().streak).toBe(0);
    expect(sim.state().maxStreak).toBe(3);
    expect(sim.state().score).toBe(30);
    expect(sim.summary().hitCount).toBeGreaterThan(0);
    expect(events.some((e) => e.type === "round_over")).toBe(true);
  });

  it("round timer completes at 60 s and emits round_over exactly once", () => {
    const sim = new JungleDodgeSim({ seed: 1 });
    const { events } = run(sim, follow(perfect), 70_000);
    expect(events.filter((e) => e.type === "round_over")).toHaveLength(1);
    expect(sim.state().elapsedMs).toBe(60_000);
    expect(sim.state().remainingMs).toBe(0);
    sim.step(1000, ds(1));
    expect(events.filter((e) => e.type === "round_over")).toHaveLength(1);
  });

  it("fit points = 60 + min(30, clean) + min(15, best streak); effort 60 even with no dodges", () => {
    const sim = new JungleDodgeSim({ seed: 9 });
    run(sim, follow(perfect));
    const s = sim.summary();
    expect(s.fitPoints).toBe(60 + Math.min(30, s.clearedCount) + Math.min(15, s.maxStreak));
    expect(s.fitPoints).toBe(93);
    const none = new JungleDodgeSim({ seed: 9 });
    run(none, follow(worst));
    expect(none.summary().clearedCount).toBe(0);
    expect(none.summary().fitPoints).toBe(60);
  });

  it("counts lane changes and crouches for the effort summary", () => {
    const sim = new JungleDodgeSim({ seed: 9 });
    run(sim, follow(perfect));
    const s = sim.summary();
    expect(s.laneChanges + s.crouches).toBeGreaterThan(0);
  });

  it("deterministic replay for identical seeds and inputs", () => {
    const a = new JungleDodgeSim({ seed: 21, difficulty: "family_standard" });
    const b = new JungleDodgeSim({ seed: 21, difficulty: "family_standard" });
    const policy: Policy = (o) => (o.id % 3 === 0 ? worst(o) : perfect(o));
    const ea = run(a, policy);
    const eb = run(b, policy);
    expect(a.summary()).toEqual(b.summary());
    expect(ea.events).toEqual(eb.events);
    const c = new JungleDodgeSim({ seed: 22, difficulty: "family_standard" });
    run(c, policy);
    expect(c.plan).not.toEqual(a.plan);
  });

  it("emits spawned and telegraph events with the right cue", () => {
    const sim = new JungleDodgeSim({ seed: 5 });
    const { events } = run(sim, follow(perfect));
    expect(events.filter((e) => e.type === "obstacle_spawned")).toHaveLength(sim.plan.length);
    const tel = events.filter((e) => e.type === "telegraph") as Extract<JungleDodgeEvent, { type: "telegraph" }>[];
    expect(tel.length).toBeGreaterThan(0);
    for (const e of tel) {
      if (e.obstacle.kind === "crouch_gate") expect(e.cue).toBe("cue_duck_down");
      if (e.obstacle.openSide === "left") expect(e.cue).toBe("cue_step_left");
      if (e.obstacle.openSide === "right") expect(e.cue).toBe("cue_step_right");
    }
  });

  it("obstacles travel from spawn y (depth 0) through the Action Line (depth 1) and despawn", () => {
    const sim = new JungleDodgeSim({ seed: 5 });
    let minY = Infinity;
    let crossed = false;
    let despawnedAfter = false;
    const ids = new Set<number>();
    let t = 0;
    while (t < 20_000) {
      sim.step(16, ds(1));
      t += 16;
      const obs = sim.state().obstacles;
      for (const o of obs) {
        ids.add(o.id);
        minY = Math.min(minY, o.baselineY);
        if (o.baselineY > 990) {
          crossed = true;
          expect(o.depth).toBeGreaterThan(1);
        }
        expect(o.baselineY).toBeLessThan(1110);
      }
      if (crossed && [...ids].some((id) => !obs.some((o) => o.id === id))) despawnedAfter = true;
    }
    expect(minY).toBeLessThan(700);
    expect(crossed && despawnedAfter).toBe(true);
  });
});
