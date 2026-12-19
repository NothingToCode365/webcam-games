import { describe, expect, it } from "vitest";
import { checkReachability, planRound, requiredGapMs, REACH_MODELS } from "./spawn.ts";
import { DIFFICULTIES, TUNABLES } from "./tunables.ts";
import { leavesOpenLane } from "./obstacles.ts";
import { Rng } from "./rng.ts";

const SEEDS = Array.from({ length: 500 }, (_, i) => i + 1);

describe("seeded rng", () => {
  it("is deterministic per seed", () => {
    const a = new Rng(42), b = new Rng(42), c = new Rng(43);
    const sa = Array.from({ length: 10 }, () => a.next());
    expect(Array.from({ length: 10 }, () => b.next())).toEqual(sa);
    expect(Array.from({ length: 10 }, () => c.next())).not.toEqual(sa);
  });
});

describe("reachability spawner", () => {
  for (const difficulty of DIFFICULTIES) {
    it(difficulty + ": 100% of waves over 500 seeds satisfy every invariant", () => {
      let total = 0;
      const kinds = new Set<string>();
      for (const seed of SEEDS) {
        const plans = planRound({ difficulty, seed });
        expect(plans.length).toBeGreaterThan(5);
        const r = checkReachability(plans, difficulty);
        if (!r.ok) throw new Error("seed " + seed + ": " + r.problems.join("; "));
        total += plans.length;
        plans.forEach((p) => kinds.add(p.kind));
      }
      expect(total).toBeGreaterThan(500 * 5);
      expect(kinds).toEqual(new Set(["crouch_gate", "low_barrier_1lane", "low_barrier_2lane", "split_gate_left_open", "split_gate_right_open"]));
    });

    it(difficulty + ": 2-lane barriers always leave exactly one open lane", () => {
      for (const seed of SEEDS.slice(0, 100)) {
        for (const p of planRound({ difficulty, seed })) {
          if (p.kind === "low_barrier_2lane") {
            expect(p.blockedLanes.length).toBe(2);
            expect(Math.abs(p.blockedLanes[0]! - p.blockedLanes[1]!)).toBe(1);
          }
        }
      }
    });
  }

  it("never blocks all lanes", () => {
    expect(leavesOpenLane({ kind: "low_barrier_2lane", blockedLanes: [0, 1, 2], openSide: null })).toBe(false);
    expect(leavesOpenLane({ kind: "crouch_gate", blockedLanes: [], openSide: null })).toBe(true);
  });

  it("same seed replays identically, different seeds differ", () => {
    expect(planRound({ difficulty: "family_standard", seed: 7 })).toEqual(planRound({ difficulty: "family_standard", seed: 7 }));
    expect(planRound({ difficulty: "family_standard", seed: 7 })).not.toEqual(planRound({ difficulty: "family_standard", seed: 8 }));
  });

  it("toddler pacing is gentler than family", () => {
    const avg = (d: "toddler_easy" | "family_standard") => SEEDS.slice(0, 50).reduce((s, seed) => s + planRound({ difficulty: d, seed }).length, 0);
    expect(avg("toddler_easy")).toBeLessThan(avg("family_standard"));
  });

  it("speed ramps over the round: later obstacles approach faster", () => {
    for (const difficulty of DIFFICULTIES) {
      const plans = planRound({ difficulty, seed: 3 });
      for (let i = 1; i < plans.length; i++) expect(plans[i]!.speedPxS).toBeGreaterThanOrEqual(plans[i - 1]!.speedPxS - 1e-9);
    }
  });

  it("spawn time = arrival - travel time, telegraph leads by the difficulty lead", () => {
    const p = planRound({ difficulty: "toddler_easy", seed: 5 })[0]!;
    expect(p.arriveAtMs - p.spawnAtMs).toBeCloseTo((310 / p.speedPxS) * 1000, 6);
    expect(p.arriveAtMs - p.telegraphAtMs).toBeCloseTo(1600, 6);
  });

  it("reach model charges standing up plus stepping after a crouch gate", () => {
    const m = REACH_MODELS.toddler_easy;
    const crouch = { kind: "crouch_gate", action: "duck", blockedLanes: [], openSide: null } as const;
    const far = { kind: "low_barrier_2lane", action: "sidestep", blockedLanes: [1, 2], openSide: null } as const;
    const fromFar: ReturnType<typeof requiredGapMs> = requiredGapMs({ ...crouch }, { ...far }, m);
    // After a crouch, lanes are all possible, so worst case is from lane 2 to lane 0 (2 steps) plus stand up.
    expect(fromFar).toBe(m.reactionMs + 2 * m.laneStepMs + m.standUpMs);
    const one = { kind: "low_barrier_1lane", action: "sidestep", blockedLanes: [0], openSide: null } as const;
    expect(requiredGapMs({ ...one }, { ...crouch }, m)).toBe(m.reactionMs + m.crouchEnterMs);
  });

  it("respects the round length", () => {
    for (const difficulty of DIFFICULTIES) {
      const end = TUNABLES.difficulties[difficulty].roundLengthS * 1000;
      for (const p of planRound({ difficulty, seed: 11 })) expect(p.arriveAtMs).toBeLessThanOrEqual(end);
    }
  });
});
