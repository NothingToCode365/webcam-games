import { describe, expect, it } from "vitest";
import { BouncyHurdles2PSim, POST_WINNER_GRACE_S } from "./sim2p.ts";
import { BouncyHurdlesSim } from "./sim.ts";
import type { HurdleInputState } from "../../motion/hurdle-input.ts";

const DT = 1 / 60;
const input = (speed01: number, justJumped = false): HurdleInputState => ({ speed01, cadenceHz: speed01 * 3, justJumped, airborne: false, tracked: true, source: "keyboard" });

function jumpFor(sim: BouncyHurdles2PSim, tag: "p1" | "p2"): boolean {
  const next = sim.hurdles(tag).find((h) => h.outcome === "pending");
  if (!next) return false;
  const ph = sim.track.physics;
  return next.gapUnits <= ph.judgeEarlyUnits * 0.8 && next.gapUnits >= -ph.judgeLateUnits;
}

function runRace(sim: BouncyHurdles2PSim, opts: { p1Speed: number; p2Speed: number; p1Jump: boolean; p2Jump: boolean; maxS?: number }) {
  const latch = { p1: false, p2: false };
  const events = [];
  for (let t = 0; t < (opts.maxS ?? 300) && !sim.isOver; t += DT) {
    const w1 = opts.p1Jump && jumpFor(sim, "p1");
    const w2 = opts.p2Jump && jumpFor(sim, "p2");
    const j1 = w1 && !latch.p1;
    const j2 = w2 && !latch.p2;
    latch.p1 = w1;
    latch.p2 = w2;
    events.push(...sim.step(DT, { p1: input(opts.p1Speed, j1), p2: input(opts.p2Speed, j2) }));
  }
  return events;
}

describe("BouncyHurdles2PSim", () => {
  it("steps P1 and P2 independently on the same seeded track", () => {
    const sim = new BouncyHurdles2PSim({ difficulty: "family_standard", seed: 9 });
    for (let i = 0; i < 300; i++) sim.step(DT, { p1: input(1), p2: input(0) });
    expect(sim.p1.distanceUnits).toBeGreaterThan(1);
    expect(sim.p2.distanceUnits).toBeLessThan(0.05);
    expect(sim.track.hurdles.length).toBe(10);
    const solo = new BouncyHurdlesSim({ difficulty: "family_standard", seed: 9 });
    expect(sim.track.hurdles).toEqual(solo.track.hurdles);
  });

  it("tags events per player", () => {
    const sim = new BouncyHurdles2PSim({ difficulty: "toddler_easy", seed: 3 });
    const ev = runRace(sim, { p1Speed: 1, p2Speed: 1, p1Jump: true, p2Jump: false });
    expect(ev.some((e) => e.player === "p1" && e.type === "hurdle_cleared")).toBe(true);
    expect(ev.some((e) => e.player === "p2" && e.type === "hurdle_stumbled")).toBe(true);
    expect(ev.filter((e) => e.player === "p1" && e.type === "hurdle_stumbled").length).toBe(0);
  });

  it("both finish: winner is the faster runner, +20 FP each", () => {
    const sim = new BouncyHurdles2PSim({ difficulty: "toddler_easy", seed: 5 });
    runRace(sim, { p1Speed: 1, p2Speed: 0.8, p1Jump: true, p2Jump: true });
    const s = sim.summary();
    expect(sim.isOver).toBe(true);
    expect(s.bothFinished).toBe(true);
    expect(s.winner).toBe("p1");
    expect(s.p1.fitPoints).toBe(220 + 20);
    expect(s.p2.fitPoints).toBe(220 + 20);
  });

  it("P2 wins when P2 is faster", () => {
    const sim = new BouncyHurdles2PSim({ difficulty: "toddler_easy", seed: 5 });
    runRace(sim, { p1Speed: 0.8, p2Speed: 1, p1Jump: true, p2Jump: true });
    expect(sim.summary().winner).toBe("p2");
  });

  it("identical runners tie", () => {
    const sim = new BouncyHurdles2PSim({ difficulty: "toddler_easy", seed: 5 });
    runRace(sim, { p1Speed: 1, p2Speed: 1, p1Jump: true, p2Jump: true });
    const s = sim.summary();
    expect(s.winner).toBe("tie");
    expect(s.bothFinished).toBe(true);
  });

  it("ends after the post-winner grace if the other runner never finishes", () => {
    const sim = new BouncyHurdles2PSim({ difficulty: "family_standard", seed: 5 });
    runRace(sim, { p1Speed: 1, p2Speed: 0, p1Jump: true, p2Jump: false, maxS: 200 });
    expect(sim.isOver).toBe(true);
    const s = sim.summary();
    expect(s.winner).toBe("p1");
    expect(s.bothFinished).toBe(false);
    expect(s.raceTimeSec - s.p1.finishTimeSec).toBeGreaterThanOrEqual(POST_WINNER_GRACE_S - 0.05);
    expect(s.raceTimeSec - s.p1.finishTimeSec).toBeLessThan(POST_WINNER_GRACE_S + 0.2);
    expect(s.p2.fitPoints).toBeGreaterThanOrEqual(60 + 20);
  });
});

describe("1P regression", () => {
  it("1P sim still finishes a clean race with unchanged Fit Points", () => {
    const sim = new BouncyHurdlesSim({ difficulty: "toddler_easy", seed: 5 });
    let latch = false;
    for (let t = 0; t < 200 && !sim.isOver; t += DT) {
      const next = sim.hurdles().find((h) => h.outcome === "pending");
      const ph = sim.track.physics;
      const want = !!next && next.gapUnits <= ph.judgeEarlyUnits * 0.8 && next.gapUnits >= -ph.judgeLateUnits;
      const fire = want && !latch;
      latch = want;
      sim.step(DT, input(1, fire));
    }
    const s = sim.summary();
    expect(s.completed).toBe(true);
    expect(s.hurdlesCleared).toBe(10);
    expect(s.fitPoints).toBe(220);
  });
});
