import { describe, expect, it } from "vitest";
import repoText from "./tunables.json?raw";
import { ENGINEERING, TUNABLES } from "./tunables.ts";

// Self-contained: fixed expected values from Designer's pass-the-banana gameplay-tunables.json.
const repo = JSON.parse(repoText);

describe("Pass the Banana tunables", () => {
  it("repo tunables.json is the Designer's Pass the Banana file", () => {
    expect(repo.game).toBe("Pass the Banana");
    expect(repo.version).toBe(1);
    for (const k of ["perspective_track", "relay_structure", "cadence_and_lunge_thresholds", "barriers", "handoff_transition", "team_fit_points_formula"]) expect(repo[k]).toBeDefined();
  });

  it("matches relay structure", () => {
    expect([...TUNABLES.supportedPlayers]).toEqual([1, 2, 3, 4]);
    expect(TUNABLES.legDistanceM).toBe(100);
    expect(TUNABLES.difficulties.toddler_easy.targetLegDurationS).toBe(12);
    expect(TUNABLES.difficulties.family_standard.targetLegDurationS).toBe(11);
    expect(TUNABLES.difficulties.toddler_easy.maxSpeedMps).toBe(12.5);
    expect(TUNABLES.difficulties.family_standard.maxSpeedMps).toBe(13.5);
    expect(TUNABLES.difficulties.toddler_easy.floorCreepMps).toBe(2.2);
    expect(TUNABLES.difficulties.family_standard.floorCreepMps).toBe(0.6);
  });

  it("matches cadence, lunge pad and barrier presets", () => {
    const t = TUNABLES.difficulties.toddler_easy;
    const f = TUNABLES.difficulties.family_standard;
    expect([t.runMinStepsPerSec, f.runMinStepsPerSec]).toEqual([1.2, 2]);
    expect([t.stepDistanceM, f.stepDistanceM]).toEqual([2.4, 2]);
    expect([t.lungePadIntervalS, f.lungePadIntervalS]).toEqual([3.4, 2.8]);
    expect([t.lungePadActiveWindowS, f.lungePadActiveWindowS]).toEqual([2.6, 2]);
    expect([t.lungePadBoostM, f.lungePadBoostM]).toEqual([11, 9]);
    expect([t.lungePadSpeedMult, f.lungePadSpeedMult]).toEqual([1.25, 1.3]);
    expect([t.lungePadSpeedDurationS, f.lungePadSpeedDurationS]).toEqual([1.4, 1.2]);
    expect([t.barrierSpawnIntervalS, f.barrierSpawnIntervalS]).toEqual([3.8, 2.7]);
    expect([t.barrierTravelTimeS, f.barrierTravelTimeS]).toEqual([2.2, 1.75]);
    expect([t.bonkSpeedMult, f.bonkSpeedMult]).toEqual([0.72, 0.58]);
    expect([t.bonkSlowdownS, f.bonkSlowdownS]).toEqual([0.85, 1.15]);
    expect([t.cleanDodgeBonusM, f.cleanDodgeBonusM]).toEqual([3, 2.5]);
    expect(t.barrierMaxSimultaneous).toBe(1);
  });

  it("matches handoff transition and handoff zone", () => {
    expect(TUNABLES.handoff).toEqual({
      countdownBannerLeadS: 0.5,
      stepInDwellS: 0.45,
      waveToGrabEnabled: true,
      waveWristAboveShoulderNorm: 0.08,
      waveHorizontalSwingNorm: 0.07,
      smoothHandoffWindowS: 3,
      autoAssistTimeoutS: 6.5,
    });
    expect(TUNABLES.handoffZone).toEqual({ centerX: 960, centerY: 950, boxWidthPx: 560, boxHeightPx: 220 });
    expect(ENGINEERING.perfectWindowS).toBeLessThan(TUNABLES.handoff.smoothHandoffWindowS);
  });

  it("matches team Fit Points formula", () => {
    expect(TUNABLES.fitPoints).toEqual({
      baseCompletionPerPlayer: 120,
      timeBonusPerSecond: 12,
      targetSecondsPerPlayer: 14,
      cleanDodgePoints: 15,
      lungePadHitPoints: 20,
      smoothHandoffBonusPoints: 35,
      toddlerCheerFloorPoints: 100,
    });
  });
});
