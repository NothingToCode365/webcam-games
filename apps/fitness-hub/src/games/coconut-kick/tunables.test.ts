import { describe, expect, it } from "vitest";
import { ENGINEERING, TUNABLES } from "./tunables.ts";
import { computeFitPoints, comboMultiplier } from "./sim.ts";

// KB-1: self-contained assertions against the repo's copied tunables.json (no Designer kit imports).
describe("KB-1 Coconut Kick tunables", () => {
  it("round and modes", () => {
    expect(TUNABLES.designFrame).toEqual([1920, 1080]);
    expect(TUNABLES.roundDurationS).toBe(60);
    expect(TUNABLES.bonusFinaleStartRemainingS).toBe(12);
    expect(TUNABLES.playerCounts).toEqual([1, 2]);
    expect(TUNABLES.targetAirspace).toEqual({ xMin: 180, xMax: 1740, yMin: 180, yMax: 620 });
    expect(TUNABLES.kickZone.activeKickXBounds).toEqual([260, 1660]);
  });

  it("difficulty presets", () => {
    const e = TUNABLES.difficulties.toddler_easy;
    const f = TUNABLES.difficulties.family_standard;
    expect([e.maxActiveBalls, f.maxActiveBalls]).toEqual([2, 2]);
    expect([e.ballScale, f.ballScale]).toEqual([1.08, 0.96]);
    expect([e.kickHitboxRadiusPx, f.kickHitboxRadiusPx]).toEqual([145, 115]);
    expect([e.minKickSpeedPxS, f.minKickSpeedPxS]).toEqual([210, 320]);
    expect([e.aimAssistConeDeg, e.aimAssistStrength]).toEqual([38, 0.78]);
    expect([f.aimAssistConeDeg, f.aimAssistStrength]).toEqual([24, 0.52]);
    expect(e.targetScale).toEqual({ standard: 1.15, moving: 1.08, gold_bonus: 1.18 });
    expect(f.targetScale).toEqual({ standard: 0.96, moving: 0.94, gold_bonus: 1.05 });
    expect([e.movingTargetSpeedPxS, f.movingTargetSpeedPxS]).toEqual([110, 195]);
    expect([e.targetRespawnDelayS, f.targetRespawnDelayS]).toEqual([0.55, 0.4]);
    expect([e.maxSimultaneousTargets, f.maxSimultaneousTargets]).toEqual([3, 4]);
    expect(e.bodyPartsEnabled).toEqual(["left_ankle", "right_ankle", "left_knee", "right_knee", "left_wrist", "right_wrist"]);
  });

  it("ball physics", () => {
    const b = TUNABLES.ball;
    expect(b.gravityPxS2).toBe(1180);
    expect(b.floorBounceYPx).toBe(965);
    expect(b.bounceRestitution).toBe(0.84);
    expect(b.idleBounceApexYPx).toBe(770);
    expect(b.maxBounceHeightPx).toBe(210);
    expect(b.kickLaunchSpeedPxS).toEqual({ min: 1150, max: 1650 });
    expect(b.flightTimeToTargetS).toEqual({ min: 0.34, max: 0.56 });
    expect(b.goldenBallSpawnChance).toBe(0.2);
    expect(b.goldenBallGuaranteedInFinale).toBe(true);
    expect(b.goldenBallMultiplier).toBe(2);
  });

  it("targets", () => {
    expect(TUNABLES.targets.standard).toMatchObject({ baseRadiusPx: 98, points: 5, spawnYRangePx: [210, 560], bobAmplitudePx: 14, bobPeriodS: 2.6 });
    expect(TUNABLES.targets.moving).toMatchObject({ baseRadiusPx: 94, points: 10, spawnYRangePx: [200, 480], patrolXRangePx: [240, 1680], bobAmplitudePx: 22, bobPeriodS: 1.9 });
    expect(TUNABLES.targets.gold_bonus).toMatchObject({ baseRadiusPx: 118, points: 50, spawnPosPx: [960, 310], hoverXAmplitudePx: 160, hoverPeriodS: 3.2, finaleOnly: true });
  });

  it("scoring, combos and fit points", () => {
    const s = TUNABLES.scoring;
    expect([s.standardTargetPts, s.movingTargetPts, s.goldBonusTargetPts, s.goldenBallMultiplier]).toEqual([5, 10, 50, 2]);
    expect(s.comboWindowS).toBe(3.8);
    expect(s.comboThresholds).toEqual([
      { streak: 2, multiplier: 1.5, badgeText: "x2" },
      { streak: 4, multiplier: 2, badgeText: "x3" },
      { streak: 7, multiplier: 2.5, badgeText: "x4!" },
    ]);
    expect(TUNABLES.fitPoints).toEqual({ baseCompletionFp: 25, scoreDivisor: 5, perKickFp: 1, bonusTargetClearFp: 20 });
    expect(comboMultiplier(1)).toBe(1);
    expect(comboMultiplier(2)).toBe(1.5);
    expect(comboMultiplier(4)).toBe(2);
    expect(comboMultiplier(9)).toBe(2.5);
    // 25 + floor(60/5) + 8 + 20
    expect(computeFitPoints(60, 8, true, true)).toBe(65);
    expect(computeFitPoints(60, 8, false, false)).toBe(20);
    expect(ENGINEERING.maxKickAngleDeg).toBeGreaterThan(38);
  });
});
