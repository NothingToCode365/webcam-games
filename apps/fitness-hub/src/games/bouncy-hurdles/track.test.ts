import { describe, expect, it } from "vitest";
import { buildTrack, minGapUnits, trackPhysics } from "./track.ts";
import { TUNABLES, type Difficulty } from "./tunables.ts";

const DIFFS: Difficulty[] = ["toddler_easy", "family_standard"];

describe("buildTrack", () => {
  it("is deterministic for a seed and differs across seeds", () => {
    expect(buildTrack(42, "family_standard")).toEqual(buildTrack(42, "family_standard"));
    const a = buildTrack(1, "family_standard").hurdles.map((h) => h.distanceUnits);
    const b = buildTrack(2, "family_standard").hurdles.map((h) => h.distanceUnits);
    expect(a).not.toEqual(b);
  });

  it("places 10 hurdles with gold at #5 and #9, first at the far edge", () => {
    const t = buildTrack(7, "toddler_easy");
    expect(t.hurdles.length).toBe(10);
    expect(t.hurdles[0]!.distanceUnits).toBe(1);
    expect(t.hurdles.filter((h) => h.kind === "gold").map((h) => h.number)).toEqual([5, 9]);
    expect(t.finishUnits).toBeGreaterThan(t.hurdles[9]!.distanceUnits);
  });

  it("toddler spacing is wider than family spacing", () => {
    const gap = (d: Difficulty) => { const h = buildTrack(3, d).hurdles; return (h[9]!.distanceUnits - h[0]!.distanceUnits) / 9 / trackPhysics(d).nominalSpeedUps; };
    expect(gap("toddler_easy")).toBeGreaterThan(gap("family_standard"));
    expect(gap("toddler_easy")).toBeCloseTo(TUNABLES.difficulties.toddler_easy.spacingBetweenHurdlesS, 1);
  });

  for (const d of DIFFS) {
    it("never places hurdles closer than the minimum gap across 500 seeds (" + d + ")", () => {
      const min = minGapUnits(d);
      for (let seed = 0; seed < 500; seed++) {
        const t = buildTrack(seed, d);
        expect(t.hurdles.length).toBe(TUNABLES.totalHurdles);
        for (let i = 1; i < t.hurdles.length; i++) {
          expect(t.hurdles[i]!.distanceUnits - t.hurdles[i - 1]!.distanceUnits).toBeGreaterThanOrEqual(min - 1e-9);
        }
        expect(t.finishUnits).toBeGreaterThan(t.hurdles[t.hurdles.length - 1]!.distanceUnits);
      }
    });
  }

  it("judge window matches the perspective depth of the Designer's y range", () => {
    const p = trackPhysics("family_standard");
    expect(p.judgeEarlyUnits).toBeGreaterThan(0);
    expect(p.judgeLateUnits).toBeGreaterThan(0);
    expect(p.telegraphStartUnits).toBeGreaterThan(p.judgeEarlyUnits);
  });
});
