import { describe, expect, it } from "vitest";
import { TUNABLES, parseTunables, rampAt } from "./tunables.ts";
import raw from "./tunables.json" with { type: "json" };

describe("jungle dodge tunables (MESSY-28)", () => {
  it("loads Designer geometry", () => {
    expect(TUNABLES.spawnY).toBe(640);
    expect(TUNABLES.actionLineY).toBe(950);
    expect(TUNABLES.judgeBeforeY).toBe(920);
    expect(TUNABLES.judgeAfterY).toBe(990);
    expect(TUNABLES.despawnY).toBe(1070);
  });
  it("loads both difficulties", () => {
    const t = TUNABLES.difficulties.toddler_easy;
    expect(t.roundLengthS).toBe(60);
    expect(t.travelTimeS).toEqual({ start: 4.2, end: 3.2 });
    expect(t.minGapS).toBe(2.6);
    expect(t.telegraphLeadS).toBe(1.6);
    const f = TUNABLES.difficulties.family_standard;
    expect(f.gapS).toEqual({ start: 2.8, end: 1.8 });
    expect(f.streakSpeedPer5).toBe(0.04);
    expect(f.streakSpeedMax).toBe(0.2);
  });
  it("loads rules, hit and scoring", () => {
    expect(TUNABLES.crouchGateMinSpacingS).toBe(2);
    expect(TUNABLES.invulnerabilityAfterBonkMs).toBe(1200);
    expect(TUNABLES.scoring.cleanPoints).toBe(10);
    expect(TUNABLES.fitPoints.effortBase).toBe(60);
  });
  it("rejects malformed data", () => {
    const bad = structuredClone(raw) as Record<string, unknown>;
    delete bad.scoring;
    expect(() => parseTunables(bad)).toThrow();
  });
  it("ramps linearly and clamps", () => {
    expect(rampAt({ start: 4, end: 2 }, 0.5)).toBe(3);
    expect(rampAt({ start: 4, end: 2 }, 2)).toBe(2);
  });
});
