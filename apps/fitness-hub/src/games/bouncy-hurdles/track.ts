import { Rng } from "./rng.ts";
import { TUNABLES, type BouncyHurdlesTunables, type Difficulty } from "./tunables.ts";

/**
 * Track distances are in "approach units": 1 unit = the track distance a hurdle covers from the
 * far edge (spawn) to the Jump Line. At nominal pace the runner covers 1 unit in approachTravelTimeS.
 */

export interface TrackPhysics {
  difficulty: Difficulty;
  /** Nominal pace, approach units per second, at speed01 = 1. */
  nominalSpeedUps: number;
  /** Judge window before / after the Jump Line, in approach units (perspective depth). */
  judgeEarlyUnits: number;
  judgeLateUnits: number;
  /** Distance before the Jump Line at which the telegraph cue starts / ends, in approach units. */
  telegraphStartUnits: number;
  telegraphEndUnits: number;
  /** Visible range ahead of the Jump Line (far edge), in approach units. */
  visibleAheadUnits: number;
}

export type HurdleKind = "standard" | "gold";

export interface HurdleSpec {
  /** 0-based index. */
  index: number;
  /** 1-based hurdle number as the Designer counts them. */
  number: number;
  kind: HurdleKind;
  /** Distance from the start, in approach units. The runner meets it when distanceUnits == distanceUnits. */
  distanceUnits: number;
}

export interface Track {
  seed: number;
  difficulty: Difficulty;
  hurdles: readonly HurdleSpec[];
  /** Finish tape distance, in approach units. */
  finishUnits: number;
  physics: TrackPhysics;
  /** Minimum allowed gap between consecutive hurdles, in approach units. */
  minGapUnits: number;
}

/** Perspective depth of a screen y, matching the Designer's projection (linear in screen y). */
export function depthAtY(y: number, t: BouncyHurdlesTunables = TUNABLES): number {
  return (y - t.track.vanishingPointY) / (t.track.nearEdgeY - t.track.vanishingPointY);
}

export function trackPhysics(difficulty: Difficulty, t: BouncyHurdlesTunables = TUNABLES): TrackPhysics {
  const far = depthAtY(t.track.farEdgeY, t);
  const line = depthAtY(t.jumpLine.y, t);
  const span = line - far;
  const units = (y: number): number => (depthAtY(y, t) - line) / span; // negative = before the line
  return {
    difficulty,
    nominalSpeedUps: 1 / t.difficulties[difficulty].approachTravelTimeS,
    judgeEarlyUnits: -units(t.jumpLine.earlyForgiveY),
    judgeLateUnits: units(t.jumpLine.lateForgiveY),
    telegraphStartUnits: -units(t.jumpLine.telegraphStartY),
    telegraphEndUnits: -units(t.jumpLine.telegraphEndY),
    visibleAheadUnits: 1,
  };
}

/** Jump arc durations (engineering defaults), seconds. */
export const JUMP_ARC_S: Record<Difficulty, number> = { toddler_easy: 0.7, family_standard: 0.6 };
/** Landing recovery after a jump (engineering default), seconds. */
export const LANDING_RECOVERY_S = 0.15;
/** Extra stride buffer between hurdles (engineering default), seconds. */
export const STRIDE_BUFFER_S = 0.3;
/** Seeded spacing variation, +/- fraction of the Designer spacing. */
export const SPACING_JITTER = 0.06;

export function minGapUnits(difficulty: Difficulty, t: BouncyHurdlesTunables = TUNABLES): number {
  const v = trackPhysics(difficulty, t).nominalSpeedUps;
  const seconds = Math.max(
    JUMP_ARC_S[difficulty] + LANDING_RECOVERY_S + STRIDE_BUFFER_S,
    t.minRecoveryAfterKnockS + JUMP_ARC_S[difficulty],
  );
  return seconds * v;
}

export function buildTrack(seed: number, difficulty: Difficulty, t: BouncyHurdlesTunables = TUNABLES): Track {
  const rng = new Rng(seed);
  const physics = trackPhysics(difficulty, t);
  const spacingS = t.difficulties[difficulty].spacingBetweenHurdlesS;
  const minGap = minGapUnits(difficulty, t);
  const hurdles: HurdleSpec[] = [];
  // First hurdle starts at the far edge, one approach unit ahead of the runner.
  let d = 1;
  for (let i = 0; i < t.totalHurdles; i++) {
    if (i > 0) {
      const jitter = 1 + rng.range(-SPACING_JITTER, SPACING_JITTER);
      const gap = Math.max(minGap, spacingS * jitter * physics.nominalSpeedUps);
      d += gap;
    }
    const number = i + 1;
    hurdles.push({ index: i, number, kind: t.goldHurdleIndices.includes(number) ? "gold" : "standard", distanceUnits: d });
  }
  const last = hurdles[hurdles.length - 1]!;
  const finishUnits = last.distanceUnits + t.finishTapeDelayS * physics.nominalSpeedUps;
  return { seed: seed >>> 0, difficulty, hurdles, finishUnits, physics, minGapUnits: minGap };
}
