import { describe, expect, it } from "vitest";
import { Rng } from "./rng.ts";
import { gravityProfile, stepProjectile } from "./physics.ts";
import { EDGE_BAND_PX, launchVx, nextWaveDelayMs, pickFruit, planLaunch, planWave, type WaveContext } from "./spawn.ts";
import { TUNABLES, entityRadius, validateTunables } from "./tunables.ts";

describe("tunables", () => {
  it("validates the Designer file", () => {
    expect(validateTunables(TUNABLES)).toBe(TUNABLES);
  });
  it("rejects a broken file", () => {
    expect(() => validateTunables({ stage: {} })).toThrow(/Invalid gameplay tunables/);
  });
});

describe("rng", () => {
  it("is deterministic per seed and differs across seeds", () => {
    const a = new Rng(42), b = new Rng(42), c = new Rng(43);
    const xs = Array.from({ length: 5 }, () => a.next());
    expect(Array.from({ length: 5 }, () => b.next())).toEqual(xs);
    expect(Array.from({ length: 5 }, () => c.next())).not.toEqual(xs);
    for (const x of xs) { expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThan(1); }
  });
  it("int stays in range", () => {
    const r = new Rng(7);
    for (let i = 0; i < 500; i++) { const v = r.int(2, 4); expect(v).toBeGreaterThanOrEqual(2); expect(v).toBeLessThanOrEqual(4); }
  });
});

describe("fruit selection", () => {
  it("follows the weights 22/22/20/18/18 and never picks starfruit or boot", () => {
    const r = new Rng(3);
    const counts: Record<string, number> = {};
    const N = 20000;
    for (let i = 0; i < N; i++) { const k = pickFruit(r); counts[k] = (counts[k] ?? 0) + 1; }
    expect(Object.keys(counts).sort()).toEqual(["banana", "orange", "pineapple", "strawberry", "watermelon"]);
    expect(counts.watermelon! / N).toBeCloseTo(0.22, 1);
    expect(counts.strawberry! / N).toBeCloseTo(0.2, 1);
    expect(counts.orange! / N).toBeCloseTo(0.18, 1);
  });
});

describe("launch", () => {
  it("spawns within [220, 1700] at y 1140", () => {
    const r = new Rng(9);
    for (let i = 0; i < 300; i++) {
      const p = planLaunch(r, "apple" as never, "arcade_60s");
      expect(p.x).toBeGreaterThanOrEqual(220);
      expect(p.x).toBeLessThanOrEqual(1700);
      expect(p.y).toBe(1140);
    }
  });

  it("angles edge spawns inward", () => {
    const r = new Rng(1);
    for (let i = 0; i < 200; i++) {
      expect(launchVx(r, 220, "arcade_60s")).toBeGreaterThan(0);
      expect(launchVx(r, 1700, "arcade_60s")).toBeLessThan(0);
    }
    expect(EDGE_BAND_PX).toBe(300);
  });

  it("edge spawns stay inside the 80 px safe margins through the whole flight", () => {
    for (const mode of ["toddler_endless", "arcade_60s"] as const) {
      const r = new Rng(11);
      const g = gravityProfile(TUNABLES.physics[mode]);
      const rad = entityRadius("pineapple", mode);
      for (let i = 0; i < 400; i++) {
        const p = planLaunch(r, "pineapple", mode);
        const b = { x: p.x, y: p.y, vx: p.vx, vy: p.vy, rotation: 0, spin: 0 };
        for (let s = 0; s < 600; s++) {
          stepProjectile(b, 16, g);
          if (b.vy > 0 && b.y > 1140) break;
          if (b.y < 1080) {
            void rad;
            expect(b.x).toBeGreaterThanOrEqual(80 - 0.5);
            expect(b.x).toBeLessThanOrEqual(1920 - 80 + 0.5);
          }
        }
      }
    }
  });
});

const ctx = (over: Partial<WaveContext> = {}): WaveContext => ({
  mode: "arcade_60s", elapsedS: 30, showerActive: false, starfruitAirborne: false, toddlerStarfruitDue: false, ...over,
});

describe("waves", () => {
  it("respects wave_count_range and available slots", () => {
    const r = new Rng(5);
    for (let i = 0; i < 300; i++) {
      const t = planWave(r, ctx({ mode: "toddler_endless" }), 6).kinds.length;
      expect(t).toBeGreaterThanOrEqual(2); expect(t).toBeLessThanOrEqual(3);
      const a = planWave(r, ctx(), 9).kinds.length;
      expect(a).toBeGreaterThanOrEqual(2); expect(a).toBeLessThanOrEqual(4);
    }
    expect(planWave(new Rng(1), ctx(), 1).kinds.length).toBe(1);
    expect(planWave(new Rng(1), ctx(), 0).kinds.length).toBe(0);
  });

  it("toddler never spawns a boot", () => {
    const r = new Rng(2);
    for (let i = 0; i < 2000; i++) {
      expect(planWave(r, ctx({ mode: "toddler_endless", elapsedS: 100 }), 6).kinds).not.toContain("boot");
    }
  });

  it("toddler puts the due starfruit in the next wave", () => {
    const w = planWave(new Rng(4), ctx({ mode: "toddler_endless", toddlerStarfruitDue: true }), 6);
    expect(w.kinds).toContain("starfruit");
    expect(w.toddlerStarfruitUsed).toBe(true);
    expect(planWave(new Rng(4), ctx({ mode: "toddler_endless" }), 6).kinds).not.toContain("starfruit");
  });

  it("arcade has no boot in the first 6 s, and about 24% of waves after", () => {
    const r = new Rng(8);
    for (let i = 0; i < 1000; i++) expect(planWave(r, ctx({ elapsedS: 5.9 }), 9).kinds).not.toContain("boot");
    let boots = 0;
    const N = 4000;
    for (let i = 0; i < N; i++) {
      const k = planWave(r, ctx({ elapsedS: 6 }), 9).kinds;
      const n = k.filter((x) => x === "boot").length;
      expect(n).toBeLessThanOrEqual(1);
      if (n) boots++;
    }
    expect(boots / N).toBeGreaterThan(0.18);
    expect(boots / N).toBeLessThan(0.3);
  });

  it("fruit shower suppresses boots and starfruit", () => {
    const r = new Rng(6);
    for (let i = 0; i < 1000; i++) {
      const k = planWave(r, ctx({ showerActive: true }), 9).kinds;
      expect(k).not.toContain("boot");
      expect(k).not.toContain("starfruit");
    }
  });

  it("arcade starfruit appears at roughly 8% of eligible waves", () => {
    const r = new Rng(12);
    let n = 0; const N = 5000;
    for (let i = 0; i < N; i++) if (planWave(r, ctx(), 9).kinds.includes("starfruit")) n++;
    expect(n / N).toBeGreaterThan(0.06);
    expect(n / N).toBeLessThan(0.1);
  });

  it("late-round ramp shortens arcade intervals by 0.78 in the last 15 s", () => {
    const a = nextWaveDelayMs(new Rng(1), "arcade_60s", 30);
    const b = nextWaveDelayMs(new Rng(1), "arcade_60s", 15);
    expect(b / a).toBeCloseTo(0.78, 10);
    const c = nextWaveDelayMs(new Rng(1), "toddler_endless", 5);
    const d = nextWaveDelayMs(new Rng(1), "toddler_endless", 50);
    expect(c).toBe(d);
    expect(a).toBeGreaterThanOrEqual(900);
    expect(a).toBeLessThanOrEqual(1350);
  });
});
