import { describe, expect, it } from "vitest";
import { Simulation } from "./sim.ts";
import { HITBOXES, halfWidthLane, isDirectHit } from "./collision.ts";
import { LIVES_RULES } from "./config.ts";

type Kind = "pine" | "lamp_post" | "snowplow" | "ice_wall";
const KINDS: Kind[] = ["pine", "lamp_post", "snowplow", "ice_wall"];

/** Runs the rider straight at one obstacle, offset sideways by offset lanes. */
function runInto(kind: Kind, offset: number): { lost: boolean; bonked: boolean; lives: number } {
  const sim = new Simulation(3);
  sim.spawner.generateTo(400);
  const target = sim.entities.filter((e) => e.solid).sort((a, b) => a.s - b.s)[0]!;
  target.kind = kind;
  let lost = false, bonked = false;
  let guard = 0;
  while (sim.distance < target.s + 3 && guard++ < 5000) {
    sim.laneX = target.laneX + offset;
    for (const ev of sim.update(0, 1000 / 60, 1, 0)) {
      if (ev.type === "lifeLost") lost = true;
      if (ev.type === "bonk" && ev.entity === target) bonked = true;
    }
    sim.laneX = target.laneX + offset;
  }
  return { lost, bonked, lives: sim.lives.count };
}

describe("direct hit vs graze", () => {
  it("threshold is in config, default 1.0 of the obstacle half-width", () => {
    expect(LIVES_RULES.directHitHalfWidthFraction).toBe(1.0);
  });
  for (const kind of KINDS) {
    it(kind + ": centre inside the hitbox width costs a heart", () => {
      const r = runInto(kind, halfWidthLane(kind) * 0.5);
      expect(r.bonked).toBe(true);
      expect(r.lost).toBe(true);
      expect(r.lives).toBe(2);
    });
    it(kind + ": edge graze only slows", () => {
      const r = runInto(kind, halfWidthLane(kind) + 0.08);
      expect(r.bonked).toBe(true);
      expect(r.lost).toBe(false);
      expect(r.lives).toBe(3);
    });
  }
  it("classifies by centre vs obstacle half-width", () => {
    const o = { kind: "pine" as const, laneX: 0, s: 0 };
    expect(isDirectHit(o, halfWidthLane("pine") * 0.99)).toBe(true);
    expect(isDirectHit(o, halfWidthLane("pine") * 1.01)).toBe(false);
    expect(HITBOXES.pine.widthPx).toBeGreaterThan(0);
  });
  it("invulnerability blocks a second life loss", () => {
    const sim = new Simulation(3);
    sim.lives.loseLife();
    expect(sim.lives.count).toBe(2);
    expect(sim.lives.loseLife().lostLife).toBe(false);
    expect(sim.lives.count).toBe(2);
    sim.lives.update(1800);
    expect(sim.lives.loseLife().lostLife).toBe(true);
  });
});
