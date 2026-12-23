import { describe, expect, it } from "vitest";
import { BouncyHurdlesSim, type BouncyHurdlesEvent } from "./sim.ts";
import type { HurdleInputState } from "../../motion/hurdle-input.ts";
import type { Difficulty } from "./tunables.ts";

const DT = 1 / 60;
const input = (speed01: number, justJumped = false): HurdleInputState => ({ speed01, cadenceHz: speed01 * 3, justJumped, airborne: false, tracked: true, source: "pose" });

/** Runs the sim; jumpWhen decides whether to jump this frame. */
function run(sim: BouncyHurdlesSim, maxS: number, speed01: number, jumpWhen: (sim: BouncyHurdlesSim) => boolean) {
  const events: BouncyHurdlesEvent[] = [];
  let jumpLatch = false;
  for (let t = 0; t < maxS && !sim.isOver; t += DT) {
    const want = jumpWhen(sim);
    const fire = want && !jumpLatch;
    jumpLatch = want;
    events.push(...sim.step(DT, input(speed01, fire)));
  }
  return events;
}

/** Jump when the next pending hurdle is inside the judge window. */
const smartJump = (sim: BouncyHurdlesSim): boolean => {
  const next = sim.hurdles().find((h) => h.outcome === "pending");
  if (!next) return false;
  return next.gapUnits <= sim.track.physics.judgeEarlyUnits * 0.8 && next.gapUnits >= -sim.track.physics.judgeLateUnits;
};

describe("BouncyHurdlesSim movement", () => {
  it("accelerates smoothly with running cadence", () => {
    const sim = new BouncyHurdlesSim({ difficulty: "family_standard", seed: 1 });
    const speeds: number[] = [];
    for (let i = 0; i < 120; i++) {
      sim.step(DT, input(1));
      speeds.push(sim.state().speedMps);
    }
    for (let i = 1; i < speeds.length; i++) expect(speeds[i]!).toBeGreaterThanOrEqual(speeds[i - 1]! - 1e-9);
    expect(speeds[5]!).toBeLessThan(speeds[119]!);
    expect(sim.state().distanceMeters).toBeGreaterThan(0);
  });

  it("toddler keeps gentle progress when not running; family stops", () => {
    const tod = new BouncyHurdlesSim({ difficulty: "toddler_easy", seed: 1 });
    const fam = new BouncyHurdlesSim({ difficulty: "family_standard", seed: 1 });
    for (let i = 0; i < 600; i++) {
      tod.step(DT, input(0));
      fam.step(DT, input(0));
    }
    expect(tod.state().distanceMeters).toBeGreaterThan(5);
    expect(fam.state().speedMps).toBeLessThan(0.05);
  });

  it("toddler who stops running still finishes the race", () => {
    const sim = new BouncyHurdlesSim({ difficulty: "toddler_easy", seed: 4 });
    const ev = run(sim, 200, 0, () => false);
    expect(ev.some((e) => e.type === "race_finished")).toBe(true);
    expect(sim.summary().completed).toBe(true);
  });

  it("family runner who never runs times out with completed false", () => {
    const sim = new BouncyHurdlesSim({ difficulty: "family_standard", seed: 4 });
    const ev = run(sim, 200, 0, () => false);
    const fin = ev.find((e) => e.type === "race_finished");
    expect(fin).toBeDefined();
    expect(sim.summary().completed).toBe(false);
  });
});

describe("BouncyHurdlesSim hurdles", () => {
  for (const d of ["toddler_easy", "family_standard"] as Difficulty[]) {
    it("clean jumps clear every hurdle and build the streak (" + d + ")", () => {
      const sim = new BouncyHurdlesSim({ difficulty: d, seed: 11 });
      const ev = run(sim, 200, 1, smartJump);
      const cleared = ev.filter((e) => e.type === "hurdle_cleared");
      expect(cleared.length).toBe(10);
      expect(ev.filter((e) => e.type === "hurdle_stumbled").length).toBe(0);
      expect(sim.summary().bestStreak).toBe(10);
      expect(ev.filter((e) => e.type === "jump_started").length).toBeGreaterThanOrEqual(10);
      expect(ev.filter((e) => e.type === "hurdle_approaching").length).toBe(10);
    });
  }

  it("missing jumps stumbles once per hurdle and never ends the race early", () => {
    const sim = new BouncyHurdlesSim({ difficulty: "family_standard", seed: 5 });
    const ev = run(sim, 200, 1, () => false);
    const stumbles = ev.filter((e) => e.type === "hurdle_stumbled");
    const ids = stumbles.map((e) => (e.type === "hurdle_stumbled" ? e.hurdle.index : -1));
    expect(new Set(ids).size).toBe(ids.length);
    expect(stumbles.length).toBe(10);
    expect(sim.summary().completed).toBe(true);
    expect(sim.summary().hurdlesStumbled).toBe(10);
    expect(sim.summary().score).toBe(0);
  });

  it("stumble slows the runner briefly without failing", () => {
    const sim = new BouncyHurdlesSim({ difficulty: "family_standard", seed: 5 });
    let before = 0;
    let stumbled = false;
    let minAfter = Infinity;
    for (let t = 0; t < 60 && !sim.isOver; t += DT) {
      const ev = sim.step(DT, input(1));
      if (!stumbled && ev.some((e) => e.type === "hurdle_stumbled")) {
        stumbled = true;
        before = sim.state().speedMps;
      } else if (stumbled && minAfter === Infinity) {
        for (let k = 0; k < 30; k++) sim.step(DT, input(1));
        minAfter = sim.state().speedMps;
        break;
      }
    }
    expect(stumbled).toBe(true);
    expect(minAfter).toBeLessThan(before);
    expect(sim.isOver).toBe(false);
  });

  it("clean clear gives a short speed burst", () => {
    const sim = new BouncyHurdlesSim({ difficulty: "family_standard", seed: 11 });
    let latch = false;
    let burst = false;
    let nominal = 0;
    for (let t = 0; t < 60 && !burst; t += DT) {
      const want = smartJump(sim);
      const fire = want && !latch;
      latch = want;
      const ev = sim.step(DT, input(1, fire));
      nominal = Math.max(nominal, sim.state().speedMps);
      if (ev.some((e) => e.type === "hurdle_cleared")) {
        for (let k = 0; k < 20; k++) sim.step(DT, input(1));
        expect(sim.state().speedMps).toBeGreaterThan(nominal * 1.05);
        burst = true;
      }
    }
    expect(burst).toBe(true);
  });

  it("emits milestones", () => {
    const sim = new BouncyHurdlesSim({ difficulty: "family_standard", seed: 11 });
    const ev = run(sim, 200, 1, smartJump);
    const ms = ev.filter((e) => e.type === "milestone").map((e) => (e.type === "milestone" ? e.milestone : ""));
    expect(ms).toEqual(["halfway", "final_stretch"]);
  });
});

describe("BouncyHurdlesSim summary", () => {
  it("clean race: finish event, summary and Fit Points", () => {
    const sim = new BouncyHurdlesSim({ difficulty: "family_standard", seed: 11 });
    const ev = run(sim, 200, 1, smartJump);
    const fin = ev.find((e) => e.type === "race_finished");
    expect(fin).toBeDefined();
    const s = sim.summary();
    expect(fin!.type === "race_finished" && fin!.summary).toEqual(s);
    expect(s.completed).toBe(true);
    expect(s.hurdlesCleared).toBe(10);
    expect(s.goldCleared).toBe(2);
    // 60 + 8*10 + 2*25 + 30 clean bonus
    expect(s.fitPoints).toBe(60 + 80 + 50 + 30);
    expect(s.score).toBe(80 + 50);
    expect(s.finishTimeSec).toBeGreaterThan(15);
    expect(s.finishTimeSec).toBeLessThan(45);
    expect(ev.filter((e) => e.type === "race_finished").length).toBe(1);
    expect(sim.step(DT, input(1))).toEqual([]);
  });

  it("stumbled race gets no clean bonus", () => {
    const sim = new BouncyHurdlesSim({ difficulty: "toddler_easy", seed: 3 });
    run(sim, 200, 1, () => false);
    const s = sim.summary();
    expect(s.hurdlesStumbled).toBe(10);
    expect(s.fitPoints).toBe(60);
  });
});
