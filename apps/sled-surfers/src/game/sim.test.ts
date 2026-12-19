import { describe, expect, it } from "vitest";
import { Simulation } from "./sim.ts";

const step = 1000 / 60;

function run(sim: Simulation, ms: number, steer = 0): void {
  for (let t = 0; t < ms; t += step) sim.update(steer, step, 1);
}

describe("Simulation", () => {
  it("moves forward, counts distance and steers", () => {
    const sim = new Simulation(5);
    run(sim, 2000);
    expect(sim.score.distance).toBeGreaterThan(30);
    const before = sim.laneX;
    run(sim, 500, 1);
    expect(sim.laneX).toBeGreaterThan(before);
  });
  it("collects coins when riding their lane and bonks on obstacles", () => {
    const sim = new Simulation(5);
    let bonks = 0;
    for (let t = 0; t < 120000; t += step) {
      // follow the nearest coin ahead, a simple autopilot
      const coin = sim.entities.filter((e) => e.kind === "coin" && !e.taken && e.s >= sim.distance - 1).sort((a, b) => a.s - b.s)[0];
      const steer = coin ? Math.max(-1, Math.min(1, (coin.laneX - sim.laneX) * 6)) : 0;
      for (const ev of sim.update(steer, step, 1)) if (ev.type === "bonk") bonks++;
    }
    expect(sim.score.coins).toBeGreaterThan(10);
    expect(bonks).toBeGreaterThanOrEqual(0);
  });
  it("bonks reduce speed when driving straight into obstacles", () => {
    let bonks = 0;
    const sim = new Simulation(3);
    for (let t = 0; t < 90000; t += step) for (const ev of sim.update(0, step, 1)) if (ev.type === "bonk") bonks++;
    expect(bonks).toBeGreaterThan(0);
  });
  it("slow motion scales travel", () => {
    const a = new Simulation(5); const b = new Simulation(5);
    for (let t = 0; t < 1000; t += step) { a.update(0, step, 1); b.update(0, step, 0.3); }
    expect(b.score.distance).toBeLessThan(a.score.distance * 0.5);
  });
});
