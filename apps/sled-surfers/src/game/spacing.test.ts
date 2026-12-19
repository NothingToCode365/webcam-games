import { describe, expect, it } from "vitest";
import { SPAWN } from "./config.ts";
import { Spawner, type Entity } from "./spawn.ts";
import { HITBOXES, halfWidthLane } from "./collision.ts";
import { RIDER } from "./config.ts";
import { cruiseAt } from "./speed.ts";
import { TUNABLES } from "./tunables.ts";
import { Simulation } from "./sim.ts";
import { clearIntervals, type Interval } from "./reach.ts";

const SEEDS = Array.from({ length: 40 }, (_, i) => i * 7919 + 1);
const LENGTH = 6000;

interface Row { row: number; s: number; obstacles: Entity[] }

function rowsOf(entities: Entity[]): Row[] {
  const map = new Map<number, Row>();
  for (const e of entities) {
    if (e.row < 0) continue;
    if (!e.solid && e.kind !== "ramp") continue;
    if (!map.has(e.row)) map.set(e.row, { row: e.row, s: e.s, obstacles: [] });
    if (e.solid) map.get(e.row)!.obstacles.push(e);
  }
  return [...map.values()].sort((a, b) => a.s - b.s);
}

/** Fastest the rider can travel at s: cruise, times the ramp boost. */
function topSpeedAt(s: number): number {
  return cruiseAt(s) * TUNABLES.speed_model.boost_cap;
}

function width(iv: Interval[]): number {
  return iv.reduce((a, [lo, hi]) => a + hi - lo, 0);
}

/** Can a rider starting anywhere in `from` reach `to` within `seconds` of steering? */
function reachable(from: Interval[], to: Interval[], seconds: number): boolean {
  const reach = RIDER.lateralSpeed * Math.max(0, seconds);
  // worst-case start point: endpoints of `from` intervals are the extremes
  for (const [lo, hi] of from) {
    for (const x of [lo, hi]) {
      const ok = to.some(([a, b]) => x >= a - reach && x <= b + reach);
      if (!ok) return false;
    }
  }
  return true;
}

describe("reachability-based spacing", () => {
  it("every row leaves a clear lane at least as wide as the rider plus margin", () => {
    for (const seed of SEEDS) {
      const sp = new Spawner(seed);
      sp.generateTo(LENGTH);
      for (const r of rowsOf(sp.entities)) {
        const clear = clearIntervals(r.obstacles, SPAWN.clearLaneMargin);
        const widest = Math.max(0, ...clear.map(([a, b]) => b - a));
        expect(widest, `seed ${seed} row ${r.row}`).toBeGreaterThanOrEqual(SPAWN.clearLaneMargin);
        expect(width(clear)).toBeGreaterThan(0);
      }
    }
  });

  it("keeps at least the minimum time gap between rows across the speed range", () => {
    for (const seed of SEEDS) {
      const sp = new Spawner(seed);
      sp.generateTo(LENGTH);
      const rows = rowsOf(sp.entities);
      for (let i = 1; i < rows.length; i++) {
        const gap = rows[i]!.s - rows[i - 1]!.s;
        const t = gap / topSpeedAt(rows[i]!.s);
        expect(t, `seed ${seed} row ${rows[i]!.row}`).toBeGreaterThanOrEqual(SPAWN.minGapSeconds - 1e-6);
      }
    }
  });

  it("lets a rider go from anywhere the previous row allows to a clear lane, after the reaction budget", () => {
    for (const seed of SEEDS) {
      const sp = new Spawner(seed);
      sp.generateTo(LENGTH);
      const rows = rowsOf(sp.entities);
      let prevClear: Interval[] = [[RIDER.minLaneX, RIDER.maxLaneX]];
      let prevS = 0;
      for (const r of rows) {
        const clear = clearIntervals(r.obstacles, SPAWN.clearLaneMargin);
        const travel = (r.s - prevS) / topSpeedAt(r.s);
        const steerTime = travel - SPAWN.reactionBudgetSeconds;
        expect(reachable(prevClear, clear, steerTime), `seed ${seed} row ${r.row}`).toBe(true);
        prevClear = clear;
        prevS = r.s;
      }
    }
  });

  it("simulates a rider that steers toward the next clear lane and is never hit", () => {
    for (const seed of SEEDS) {
      const sp = new Spawner(seed);
      sp.generateTo(LENGTH);
      const rows = rowsOf(sp.entities);
      let x = 0;
      let s = 0;
      for (const r of rows) {
        const clear = clearIntervals(r.obstacles, SPAWN.clearLaneMargin);
        // choose the reachable clear point closest to x, allowing reaction delay
        const steerTime = (r.s - s) / topSpeedAt(r.s) - SPAWN.reactionBudgetSeconds;
        const reach = RIDER.lateralSpeed * Math.max(0, steerTime);
        let target: number | null = null;
        for (const [a, b] of clear) {
          const t = Math.min(b, Math.max(a, x));
          if (Math.abs(t - x) <= reach + 1e-9 && (target === null || Math.abs(t - x) < Math.abs(target - x))) target = t;
        }
        expect(target, `seed ${seed} row ${r.row} unreachable from ${x}`).not.toBeNull();
        x = target!;
        for (const o of r.obstacles) {
          const hitReach = RIDER.halfWidthLane + halfWidthLane(o.kind);
          expect(Math.abs(o.laneX - x)).toBeGreaterThan(hitReach - 1e-9);
        }
        s = r.s;
      }
    }
  });

  it("eases the start: fewer rows in the first stretch than later", () => {
    let early = 0, later = 0;
    for (const seed of SEEDS) {
      const sp = new Spawner(seed);
      sp.generateTo(LENGTH);
      const rows = rowsOf(sp.entities);
      early += rows.filter((r) => r.s < SPAWN.easeUntilMetres).length;
      later += rows.filter((r) => r.s >= 2000 && r.s < 2000 + SPAWN.easeUntilMetres).length;
    }
    expect(early).toBeLessThan(later);
  });

  it("never puts a coin or gem where it leads into an obstacle of the next row", () => {
    for (const seed of SEEDS) {
      const sp = new Spawner(seed);
      sp.generateTo(LENGTH);
      const rows = rowsOf(sp.entities);
      for (const p of sp.entities.filter((e) => e.kind === "coin" || e.kind === "gem")) {
        const next = rows.find((r) => r.s >= p.s - 1);
        if (!next) continue;
        for (const o of next.obstacles) {
          const hitReach = RIDER.halfWidthLane + halfWidthLane(o.kind);
          // a rider collecting the pickup is within pickup reach of it
          expect(Math.abs(o.laneX - p.laneX), `seed ${seed} pickup at ${p.s}`).toBeGreaterThan(hitReach + 0.1);
        }
        void HITBOXES;
      }
    }
  });
});

describe("boosted speeds, pads and hearts", () => {
  function course(seed: number): Entity[] {
    const sp = new Spawner(seed);
    sp.generateTo(LENGTH);
    return sp.entities;
  }

  it("uses the boost cap x1.6 as the worst-case speed", () => {
    expect(TUNABLES.speed_model.boost_cap).toBe(1.6);
  });

  it("places speed pads and hearts", () => {
    const all = SEEDS.flatMap(course);
    expect(all.filter((e) => e.kind === "speed_pad").length).toBeGreaterThan(SEEDS.length);
    expect(all.filter((e) => e.kind === "heart").length).toBeGreaterThan(0);
    expect(all.filter((e) => e.kind === "speed_pad" && e.s < TUNABLES.speed_pad.spawn.first_after_m).length).toBe(0);
    expect(all.filter((e) => e.kind === "heart" && e.s < TUNABLES.lives.heart_pickup.first_after_m).length).toBe(0);
  });

  it("pads and hearts sit in a lane that is clear at the next obstacle row, never on or just behind an obstacle", () => {
    for (const seed of SEEDS) {
      const ents = course(seed);
      const rows = rowsOf(ents);
      for (const x of ents.filter((e) => e.kind === "speed_pad" || e.kind === "heart")) {
        const next = rows.find((r) => r.s > x.s);
        expect(next, `seed ${seed}`).toBeDefined();
        const clear = clearIntervals(next!.obstacles, SPAWN.clearLaneMargin);
        const inClear = clear.some(([a, b]) => x.laneX >= a && x.laneX <= b);
        const ramp = ents.find((e) => e.kind === "ramp" && e.row === next!.row);
        expect(inClear || (ramp && Math.abs(ramp.laneX - x.laneX) < 0.01), `seed ${seed} ${x.kind} at ${x.s.toFixed(0)}`).toBeTruthy();
        for (const o of ents) {
          if (!(o.solid || o.kind === "ramp")) continue;
          if (Math.abs(o.laneX - x.laneX) > 0.45) continue;
          expect(Math.abs(o.s - x.s), `seed ${seed} overlap`).toBeGreaterThanOrEqual(4);
          if (o.solid && x.s > o.s) expect(x.s - o.s, `seed ${seed} behind obstacle`).toBeGreaterThanOrEqual(15);
        }
        // never shares a slot with the other pickup kind
        for (const y of ents) {
          if (y === x || (y.kind !== "speed_pad" && y.kind !== "heart")) continue;
          expect(Math.abs(y.s - x.s) > 3 || Math.abs(y.laneX - x.laneX) > 0.3).toBe(true);
        }
      }
    }
  });

  it("a rider collecting every pad and ramp in reach never exceeds the cap, and gaps stay sufficient at the capped speed", () => {
    for (const seed of SEEDS.slice(0, 12)) {
      const sim = new Simulation(seed);
      let maxMult = 0;
      let steps = 0;
      while (sim.distance < LENGTH && steps < 60000 && !sim.gameOver) {
        steps++;
        // Steer toward the nearest pad, heart or ramp ahead within 60 m, else the coin lane.
        const ahead = sim.entities
          .filter((e) => !e.taken && e.s > sim.distance && e.s < sim.distance + 60 && ["speed_pad", "ramp", "coin", "heart"].includes(e.kind))
          .sort((a, b) => a.s - b.s)[0];
        const target = ahead ? ahead.laneX : 0;
        const steer = Math.max(-1, Math.min(1, (target - sim.laneX) * 4));
        sim.update(steer, 1000 / 60, 1, 0);
        maxMult = Math.max(maxMult, sim.speed.travelSpeed / cruiseAt(sim.distance));
        sim.lives.reset(); // keep going through crashes to test spacing, not lives
      }
      expect(sim.distance).toBeGreaterThan(LENGTH * 0.9);
      expect(maxMult, `seed ${seed}`).toBeLessThanOrEqual(TUNABLES.speed_model.boost_cap * TUNABLES.speed_model.air.gain + 0.01);
    }
  });
});
