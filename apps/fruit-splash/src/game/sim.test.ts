import { describe, expect, it } from "vitest";
import { FruitSplashSim, type SimEvent } from "./sim.ts";
import type { HandId } from "../tracking/types.ts";

const DT = 16;
const noHands = { segments: [] };

/** Horizontal swipe across the whole stage at y. */
const swipe = (y: number, handId: HandId = "hand_0_left") => ({
  segments: [{ prev: { x: 0, y }, curr: { x: 1920, y }, velocityPxS: 3000, handId }],
});

function run(sim: FruitSplashSim, ms: number, frame: { segments: never[] } | ReturnType<typeof swipe> = noHands): SimEvent[] {
  const out: SimEvent[] = [];
  for (let t = 0; t < ms; t += DT) out.push(...sim.step(DT, frame));
  return out;
}

const types = (e: SimEvent[]) => e.map((x) => x.type);

describe("slicing", () => {
  it("a fast swipe across a fruit slices it, emits fruit_sliced with angle and creates two halves", () => {
    const sim = new FruitSplashSim({ mode: "toddler_endless", autoSpawn: false });
    const f = sim.addEntity("watermelon", 960, 500);
    const ev = sim.step(DT, swipe(520));
    const sliced = ev.find((e) => e.type === "fruit_sliced");
    expect(sliced).toMatchObject({ id: f.id, kind: "watermelon", points: 10, handId: "hand_0_left" });
    expect((sliced as { angleRad: number }).angleRad).toBeCloseTo(0, 10);
    expect(sim.halves).toHaveLength(2);
    expect(sim.entities).toHaveLength(0);
    expect(sim.fruitsSliced).toBe(1);
    expect(sim.score).toBe(10);
  });

  it("a swipe outside the padded radius misses", () => {
    const sim = new FruitSplashSim({ mode: "toddler_endless", autoSpawn: false });
    sim.addEntity("orange", 960, 500); // radius ~112, effective ~216
    const ev = sim.step(DT, swipe(500 - 230));
    expect(types(ev)).not.toContain("fruit_sliced");
    expect(sim.fruitsSliced).toBe(0);
  });

  it("one fruit is sliced only once even if several hands cross it", () => {
    const sim = new FruitSplashSim({ mode: "arcade_60s", autoSpawn: false });
    sim.addEntity("banana", 960, 500);
    const ev = sim.step(DT, { segments: [...swipe(500).segments, ...swipe(510, "hand_1_right").segments] });
    expect(ev.filter((e) => e.type === "fruit_sliced")).toHaveLength(1);
  });

  it("pineapple is worth 15", () => {
    const sim = new FruitSplashSim({ mode: "arcade_60s", autoSpawn: false });
    sim.addEntity("pineapple", 960, 500);
    sim.step(DT, swipe(500));
    expect(sim.score).toBe(15);
  });

  it("an unsliced fruit falling back down emits fruit_missed", () => {
    const sim = new FruitSplashSim({ mode: "toddler_endless", autoSpawn: false });
    sim.addEntity("apple" as never, 900, 1100, 0, 300);
    const ev = run(sim, 1000);
    expect(types(ev)).toContain("fruit_missed");
  });
});

describe("toddler endless", () => {
  it("never spawns a Stinky Boot and has no timer or round over", () => {
    const sim = new FruitSplashSim({ mode: "toddler_endless", seed: 5 });
    const kinds = new Set<string>();
    for (let t = 0; t < 180_000; t += DT) {
      for (const e of sim.step(DT, noHands)) if (e.type === "wave_spawned") e.kinds.forEach((k) => kinds.add(k));
      expect(sim.phase).toBe("playing");
    }
    expect(kinds.has("boot")).toBe(false);
    expect(sim.remainingMs).toBe(Infinity);
  });

  it("respects max 6 simultaneous fruits", () => {
    const sim = new FruitSplashSim({ mode: "toddler_endless", seed: 8 });
    for (let t = 0; t < 60_000; t += DT) {
      sim.step(DT, noHands);
      expect(sim.entities.length).toBeLessThanOrEqual(6);
    }
  });

  it("triggers the Rainbow Starfruit every 10 slices", () => {
    const sim = new FruitSplashSim({ mode: "toddler_endless", autoSpawn: true, seed: 3 });
    let starSeen = 0;
    let slicesAtStar: number[] = [];
    let regular = 0;
    for (let i = 0; i < 120_000 / DT && starSeen < 2; i++) {
      // slice everything on screen with a sweep over several heights
      const y = 200 + ((i * 37) % 800);
      const ev = sim.step(DT, swipe(y));
      for (const e of ev) {
        if (e.type === "fruit_sliced" && e.kind !== "starfruit" && !sim.showerActive) regular++;
        if (e.type === "wave_spawned" && e.kinds.includes("starfruit")) {
          starSeen++;
          slicesAtStar.push(regular);
        }
      }
    }
    expect(starSeen).toBe(2);
    // Due after exactly 10 non-shower slices; it appears in the next wave, and fruits
    // already airborne can still be sliced in between, so allow a few extra.
    expect(slicesAtStar[0]).toBe(10);
    expect(slicesAtStar[1]).toBeGreaterThanOrEqual(20);
    expect(slicesAtStar[1]).toBeLessThanOrEqual(23);
  });

  it("slicing the starfruit starts a 5 s Fruit Shower and awards 25", () => {
    const sim = new FruitSplashSim({ mode: "toddler_endless", autoSpawn: false });
    sim.addEntity("starfruit", 960, 500);
    const ev = sim.step(DT, swipe(500));
    expect(ev).toContainEqual({ type: "starfruit_frenzy_started", durationMs: 5000 });
    expect(sim.score).toBe(25);
    expect(sim.showerActive).toBe(true);
    const later = run(sim, 4900);
    expect(types(later)).not.toContain("starfruit_frenzy_ended");
    const end = run(sim, 300);
    expect(types(end)).toContain("starfruit_frenzy_ended");
    expect(sim.showerActive).toBe(false);
  });

  it("the shower spawns fruit about every 360 ms", () => {
    const sim = new FruitSplashSim({ mode: "toddler_endless", autoSpawn: true, seed: 2 });
    sim.addEntity("starfruit", 960, 500);
    sim.step(DT, swipe(500));
    let spawned = 0;
    for (let t = 0; t < 4800; t += DT) {
      sim.step(DT, noHands);
      spawned = Math.max(spawned, 0);
    }
    // count via spawn positions is indirect; count entities created by checking ids
    // 1 starfruit + shower spawns; fewer than 4800/360 if the 6-fruit cap skipped some
    expect(sim.spawned).toBeGreaterThanOrEqual(8);
    expect(sim.spawned).toBeLessThanOrEqual(1 + Math.ceil(4800 / 360) + 1);
  });
});

describe("arcade 60s", () => {
  it("has no boot during the first 6 s and can spawn boots after", () => {
    let early = 0, late = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const sim = new FruitSplashSim({ mode: "arcade_60s", seed });
      for (let t = 0; t < 60_000; t += DT) {
        for (const e of sim.step(DT, noHands)) {
          if (e.type === "wave_spawned" && e.kinds.includes("boot")) {
            if (sim.elapsedS < 6) early++; else late++;
          }
        }
      }
    }
    expect(early).toBe(0);
    expect(late).toBeGreaterThan(0);
  });

  it("respects max 9 simultaneous entities", () => {
    const sim = new FruitSplashSim({ mode: "arcade_60s", seed: 4 });
    for (let t = 0; t < 60_000; t += DT) {
      sim.step(DT, noHands);
      expect(sim.entities.length).toBeLessThanOrEqual(9);
    }
  });

  it("Fruit Shower suppresses boots for 5 s", () => {
    for (let seed = 1; seed <= 20; seed++) {
      const sim = new FruitSplashSim({ mode: "arcade_60s", seed });
      run(sim, 10_000);
      sim.addEntity("starfruit", 960, 300);
      sim.step(DT, swipe(300));
      expect(sim.showerActive).toBe(true);
      const start = sim.timeMs;
      while (sim.showerActive) {
        for (const e of sim.step(DT, noHands)) {
          if (e.type === "wave_spawned") expect(e.kinds).not.toContain("boot");
        }
        expect(sim.entities.some((x) => x.kind === "boot" && sim.timeMs - start < 0)).toBe(false);
      }
      expect(sim.timeMs - start).toBeGreaterThanOrEqual(5000 - DT);
      expect(sim.timeMs - start).toBeLessThanOrEqual(5000 + DT);
    }
  });

  it("boot hit: -5 points, floored at 0, emits hazard_hit with BOING! -5 and 480 ms wobble, never ends the run", () => {
    const sim = new FruitSplashSim({ mode: "arcade_60s", autoSpawn: false });
    sim.addEntity("boot", 900, 500);
    let ev = sim.step(DT, swipe(500));
    expect(ev.find((e) => e.type === "hazard_hit")).toMatchObject({ penalty: -5, scoreAfter: 0, callout: "BOING! -5", wobbleMs: 480 });
    expect(sim.score).toBe(0);
    expect(sim.phase).toBe("playing");

    sim.addEntity("watermelon", 900, 500);
    sim.step(DT, swipe(500));
    expect(sim.score).toBe(10);
    sim.addEntity("boot", 900, 500);
    ev = sim.step(DT, swipe(500));
    expect(sim.score).toBe(5);
    expect(sim.fruitsSliced).toBe(1);
    expect(sim.phase).toBe("playing");
  });

  it("a missed boot is not a fruit miss", () => {
    const sim = new FruitSplashSim({ mode: "arcade_60s", autoSpawn: false });
    sim.addEntity("boot", 900, 1100, 0, 300);
    const ev = run(sim, 1000);
    expect(types(ev)).not.toContain("fruit_missed");
  });

  const sliceOne = (sim: FruitSplashSim, kind: "watermelon" | "orange" = "watermelon") => {
    sim.addEntity(kind, 960, 500);
    return sim.step(DT, swipe(500));
  };

  it("combo x3 within the 340 ms rolling window scores +15 and JUICY x3!", () => {
    const sim = new FruitSplashSim({ mode: "arcade_60s", autoSpawn: false });
    sliceOne(sim); run(sim, 100); sliceOne(sim); run(sim, 100); sliceOne(sim);
    expect(sim.score).toBe(30);
    const ev = run(sim, 400);
    const combo = ev.find((e) => e.type === "combo_scored");
    expect(combo).toMatchObject({ count: 3, bonus: 15, callout: "JUICY x3!" });
    expect(sim.score).toBe(45);
    expect(sim.maxCombo).toBe(3);
  });

  it("combo x4 and x5 callouts", () => {
    for (const [n, callout, bonus] of [[4, "SPLASH x4!", 20], [5, "SUPER x5!", 25], [6, "SUPER x6!", 30]] as const) {
      const sim = new FruitSplashSim({ mode: "arcade_60s", autoSpawn: false });
      for (let i = 0; i < n; i++) { sliceOne(sim); if (i < n - 1) run(sim, 80); }
      const combo = run(sim, 400).find((e) => e.type === "combo_scored");
      expect(combo).toMatchObject({ count: n, bonus, callout });
    }
  });

  it("slices more than 340 ms apart do not chain", () => {
    const sim = new FruitSplashSim({ mode: "arcade_60s", autoSpawn: false });
    sliceOne(sim); run(sim, 400); sliceOne(sim); run(sim, 400); sliceOne(sim);
    const ev = run(sim, 400);
    expect(types(ev)).not.toContain("combo_scored");
    expect(sim.score).toBe(30);
    expect(sim.maxCombo).toBe(1);
  });

  it("two slices are not a combo", () => {
    const sim = new FruitSplashSim({ mode: "arcade_60s", autoSpawn: false });
    sliceOne(sim); run(sim, 50); sliceOne(sim);
    expect(types(run(sim, 400))).not.toContain("combo_scored");
  });

  it("toddler mode has no combos", () => {
    const sim = new FruitSplashSim({ mode: "toddler_endless", autoSpawn: false });
    for (let i = 0; i < 4; i++) { sim.addEntity("orange", 960, 500); sim.step(DT, swipe(500)); run(sim, 50); }
    expect(types(run(sim, 500))).not.toContain("combo_scored");
  });

  it("counts down 60 s and ends the round cleanly exactly at 0", () => {
    const sim = new FruitSplashSim({ mode: "arcade_60s", seed: 9 });
    let over: SimEvent[] = [];
    let steps = 0;
    while (sim.phase === "playing" && steps < 10_000) {
      const ev = sim.step(DT, noHands);
      if (ev.some((e) => e.type === "round_over")) over = ev;
      steps++;
    }
    expect(sim.phase).toBe("round_over");
    expect(sim.timeMs).toBe(60_000);
    expect(sim.remainingMs).toBe(0);
    expect(over.find((e) => e.type === "round_over")).toMatchObject({ type: "round_over" });
    // nothing more happens after round over
    expect(sim.step(DT, swipe(500))).toEqual([]);
    expect(sim.timeMs).toBe(60_000);
  });

  it("a pending combo is scored before round_over", () => {
    const sim = new FruitSplashSim({ mode: "arcade_60s", autoSpawn: false });
    run(sim, 59_800);
    sliceOne(sim); sliceOne(sim); sliceOne(sim);
    const ev = run(sim, 400);
    const idx = types(ev);
    expect(idx).toContain("combo_scored");
    expect(idx.indexOf("combo_scored")).toBeLessThan(idx.indexOf("round_over"));
    expect(sim.score).toBe(45);
  });

  it("is deterministic for the same seed", () => {
    const a = new FruitSplashSim({ mode: "arcade_60s", seed: 77 });
    const b = new FruitSplashSim({ mode: "arcade_60s", seed: 77 });
    const ea: SimEvent[] = [], eb: SimEvent[] = [];
    for (let t = 0; t < 30_000; t += DT) {
      const y = 300 + ((t / DT) * 13) % 500;
      ea.push(...a.step(DT, swipe(y)));
      eb.push(...b.step(DT, swipe(y)));
    }
    expect(ea).toEqual(eb);
    expect(a.score).toBe(b.score);
  });
});
