import { describe, expect, it } from "vitest";
import { integrateLane } from "./rider.ts";
import { SpeedModel, cruiseAt } from "./speed.ts";
import { mulberry32 } from "./rng.ts";
import { Spawner } from "./spawn.ts";
import { hitsRider, HITBOXES } from "./collision.ts";
import { project, depthOf } from "./projection.ts";
import { Score } from "./score.ts";

describe("integrateLane", () => {
  it("moves sideways with steer and stays inside the chute", () => {
    expect(integrateLane(0, 1, 0.5)).toBeCloseTo(0.45, 5);
    expect(integrateLane(0, -0.5, 0.5)).toBeCloseTo(-0.225, 5);
    expect(integrateLane(0.8, 1, 1)).toBe(0.86);
    expect(integrateLane(-0.8, -1, 1)).toBe(-0.86);
    expect(integrateLane(0.3, 0, 1)).toBe(0.3);
  });
});

describe("projection", () => {
  it("matches the style guide constants", () => {
    const p = project(0, 1.22, 0);
    expect(p.y).toBeCloseTo(733.3, 0);
    expect(p.x).toBeCloseTo(960, 5);
    expect(project(1, 1, 0).x).toBeCloseTo(1560, 5);
    expect(project(0, 2, 0.5).scale).toBeCloseTo(0.5, 5);
    expect(depthOf(10)).toBeCloseTo(1.22 + 3.2, 5);
  });
});

describe("speed", () => {
  it("ramps cruise speed with distance up to the max", () => {
    expect(cruiseAt(0)).toBe(22);
    expect(cruiseAt(1000)).toBeCloseTo(26, 5);
    expect(cruiseAt(100000)).toBe(44);
  });
  it("a bonk cuts speed and it recovers toward cruise", () => {
    const s = new SpeedModel();
    s.bonk("snowplow");
    expect(s.speed).toBeCloseTo(22 * 0.35, 5);
    s.update(0.5, 0);
    expect(s.speed).toBeGreaterThan(22 * 0.35);
    expect(s.speed).toBeLessThan(22);
    for (let i = 0; i < 100; i++) s.update(0.1, 0);
    expect(s.speed).toBeCloseTo(22, 3);
  });
});

describe("mulberry32", () => {
  it("is deterministic per seed and differs across seeds", () => {
    const a = mulberry32(7), b = mulberry32(7), c = mulberry32(8);
    const xs = [a(), a(), a()], ys = [b(), b(), b()], zs = [c(), c(), c()];
    expect(xs).toEqual(ys);
    expect(xs).not.toEqual(zs);
    for (const v of xs) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThan(1); }
  });
});

describe("Spawner", () => {
  it("gives the same course for the same seed", () => {
    const a = new Spawner(42); a.generateTo(1500);
    const b = new Spawner(42); b.generateTo(1500);
    expect(a.entities).toEqual(b.entities);
    const c = new Spawner(43); c.generateTo(1500);
    expect(c.entities).not.toEqual(a.entities);
  });
  it("never blocks every lane in one row and mixes obstacles, coins and gems", () => {
    const s = new Spawner(1); s.generateTo(4000);
    const obstacles = s.entities.filter((e) => e.solid);
    expect(obstacles.length).toBeGreaterThan(20);
    expect(s.entities.some((e) => e.kind === "coin")).toBe(true);
    expect(s.entities.some((e) => e.kind === "gem")).toBe(true);
    const rows = new Map<number, Set<number>>();
    for (const o of obstacles) {
      if (!rows.has(o.row)) rows.set(o.row, new Set());
      for (const lane of [-0.6, 0, 0.6]) {
        if (hitsRider(o, lane, o.s, false)) rows.get(o.row)!.add(lane);
      }
    }
    for (const blocked of rows.values()) expect(blocked.size).toBeLessThan(3);
  });
});

describe("collision", () => {
  it("uses the manifest hitboxes, scaled into lane units", () => {
    expect(HITBOXES.snowplow.widthPx).toBe(480);
    expect(HITBOXES.lamp_post.widthPx).toBe(56);
    const plow = { kind: "snowplow" as const, laneX: 0, s: 100, solid: true };
    expect(hitsRider(plow, 0.3, 100, false)).toBe(true);
    expect(hitsRider(plow, 0.7, 100, false)).toBe(false);
    const lamp = { kind: "lamp_post" as const, laneX: 0, s: 100, solid: true };
    expect(hitsRider(lamp, 0.2, 100, false)).toBe(true);
    expect(hitsRider(lamp, 0.3, 100, false)).toBe(false);
  });
  it("only hits when the rider passes the object in depth", () => {
    const lamp = { kind: "lamp_post" as const, laneX: 0, s: 100, solid: true };
    expect(hitsRider(lamp, 0, 95, false)).toBe(false);
    expect(hitsRider(lamp, 0, 100.5, false)).toBe(true);
    expect(hitsRider(lamp, 0, 104, false)).toBe(false);
  });
  it("coins are collected with a slightly wider reach", () => {
    const coin = { kind: "coin" as const, laneX: 0.3, s: 50, solid: false };
    expect(hitsRider(coin, 0, 50, true)).toBe(true);
  });
});

describe("Score", () => {
  it("counts coins, gems and distance, and tracks a new best", () => {
    const sc = new Score(100);
    sc.collect("coin"); sc.collect("coin"); sc.collect("gem");
    expect(sc.coins).toBe(2);
    expect(sc.gems).toBe(1);
    expect(sc.points).toBe(7);
    sc.advance(60.4);
    expect(sc.metres).toBe(60);
    expect(sc.newBest).toBe(false);
    sc.advance(50);
    expect(sc.newBest).toBe(true);
    expect(sc.best).toBe(110);
  });
});
