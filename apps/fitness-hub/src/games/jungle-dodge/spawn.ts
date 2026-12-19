import type { LaneIndex } from "../../tracking/lanes.ts";
import { OBSTACLE_VARIANTS, leavesOpenLane, safeLanes, weightKey, type ObstacleDef, type PlayerAction } from "./obstacles.ts";
import { Rng } from "./rng.ts";
import { TUNABLES, rampAt, type Difficulty, type JungleDodgeTunables } from "./tunables.ts";

/** A planned obstacle on the round timeline. Times are ms from round (play) start. */
export interface ObstaclePlan {
  id: number;
  kind: ObstacleDef["kind"];
  action: PlayerAction;
  blockedLanes: readonly LaneIndex[];
  openSide: "left" | "right" | null;
  /** Appears at the far edge. */
  spawnAtMs: number;
  /** Reaches the Action Line. */
  arriveAtMs: number;
  /** Base approach speed in baseline px/s (before the family streak bonus). */
  speedPxS: number;
  /** Telegraph cue time. */
  telegraphAtMs: number;
}

/**
 * Toddler movement budget used by the reachability check. Conservative on purpose:
 * a lane step includes the 120 ms lane-hold hysteresis; standing up after a crouch is slow for toddlers.
 */
export interface ReachModel {
  reactionMs: number;
  laneStepMs: number;
  crouchEnterMs: number;
  standUpMs: number;
}

export const REACH_MODELS: Record<Difficulty, ReachModel> = {
  toddler_easy: { reactionMs: 800, laneStepMs: 900, crouchEnterMs: 900, standUpMs: 900 },
  family_standard: { reactionMs: 500, laneStepMs: 650, crouchEnterMs: 650, standUpMs: 650 },
};

/** Post-obstacle player condition: lanes the player may be in, and whether they may still be crouched. */
interface PlayerAfter {
  lanes: LaneIndex[];
  crouched: boolean;
}

const START: PlayerAfter = { lanes: [1], crouched: false };

function afterClearing(def: ObstacleDef): PlayerAfter {
  return { lanes: safeLanes(def), crouched: def.kind === "crouch_gate" };
}

/** Minimum arrival gap (ms) needed to get from the previous obstacle's outcome to clearing the next one. */
export function requiredGapMs(prev: ObstacleDef | null, next: ObstacleDef, model: ReachModel): number {
  const from = prev ? afterClearing(prev) : START;
  let steps = 0;
  if (next.kind !== "crouch_gate") {
    const safe = safeLanes(next);
    // Worst case: the farthest lane the player might be in after the previous obstacle.
    let worst = 0;
    for (const a of from.lanes) {
      const best = Math.min(...safe.map((b) => Math.abs(a - b)));
      worst = Math.max(worst, best);
    }
    steps = worst;
  }
  let t = model.reactionMs + steps * model.laneStepMs;
  if (next.kind === "crouch_gate" && !from.crouched) t += model.crouchEnterMs;
  if (next.kind !== "crouch_gate" && from.crouched && steps > 0) t += model.standUpMs;
  return t;
}

export interface SpawnOptions {
  difficulty: Difficulty;
  seed: number;
  tunables?: JungleDodgeTunables;
  reach?: ReachModel;
}

/**
 * Plan the whole round's obstacles deterministically from the seed.
 * Invariants enforced:
 * - never an obstacle that blocks all lanes with a non-crouchable barrier;
 * - arrival gap >= max(difficulty gap, min gap, reachability time from the previous obstacle);
 * - no crouch gate within crouchGateMinSpacingS (2.0 s) after a crouch gate;
 * - the same action (duck / sidestep) never repeats more than no_repeat_same_action_more_than times;
 * - obstacles whose arrival would fall after the round ends are not spawned.
 */
export function planRound(opts: SpawnOptions): ObstaclePlan[] {
  const tun = opts.tunables ?? TUNABLES;
  const diff = tun.difficulties[opts.difficulty];
  const reach = opts.reach ?? REACH_MODELS[opts.difficulty];
  const rng = new Rng(opts.seed);
  const roundMs = diff.roundLengthS * 1000;
  const distance = tun.actionLineY - tun.spawnY;

  const plans: ObstaclePlan[] = [];
  let prevDef: ObstacleDef | null = null;
  let prevArrive = 0;
  let lastCrouchArrive: number | null = null;
  let lastAction: PlayerAction | null = null;
  let runLength = 0;
  let id = 1;

  // First obstacle arrives after its travel time plus a short breather.
  let nextArrive = rampAt(diff.travelTimeS, 0) * 1000 + 1000;

  while (nextArrive <= roundMs) {
    const progress = nextArrive / roundMs;
    const candidates = OBSTACLE_VARIANTS.filter((def) => {
      if (!leavesOpenLane(def)) return false;
      if (def.kind === "crouch_gate" && lastCrouchArrive !== null && nextArrive - lastCrouchArrive < tun.crouchGateMinSpacingS * 1000) return false;
      if (def.action === lastAction && runLength >= diff.noRepeatSameActionMoreThan) return false;
      return true;
    });

    const weights = candidates.map((def) => diff.weights[weightKey(def.kind)] / OBSTACLE_VARIANTS.filter((v) => v.kind === def.kind).length);
    const pick = pickWeighted(rng, candidates, weights);

    // Enforce the gap against both the cadence and the reachability budget.
    const cadenceGap = Math.max(diff.minGapS, rampAt(diff.gapS, progress)) * 1000;
    const need = Math.max(cadenceGap, requiredGapMs(prevDef, pick, reach));
    const arrive = plans.length === 0 ? nextArrive : Math.max(nextArrive, prevArrive + need);
    if (arrive > roundMs) break;

    const travelS = rampAt(diff.travelTimeS, arrive / roundMs);
    const speed = distance / travelS;
    plans.push({
      id: id++,
      kind: pick.kind,
      action: pick.action,
      blockedLanes: pick.blockedLanes,
      openSide: pick.openSide,
      spawnAtMs: arrive - travelS * 1000,
      arriveAtMs: arrive,
      speedPxS: speed,
      telegraphAtMs: arrive - diff.telegraphLeadS * 1000,
    });

    if (pick.kind === "crouch_gate") lastCrouchArrive = arrive;
    runLength = pick.action === lastAction ? runLength + 1 : 1;
    lastAction = pick.action;
    prevDef = pick;
    prevArrive = arrive;
    const nextProgress = (arrive + cadenceGap) / roundMs;
    nextArrive = arrive + Math.max(diff.minGapS, rampAt(diff.gapS, nextProgress)) * 1000;
  }
  return plans;
}

function pickWeighted(rng: Rng, items: readonly ObstacleDef[], weights: readonly number[]): ObstacleDef {
  const total = weights.reduce((s, w) => s + w, 0);
  let r = rng.next() * total;
  for (let i = 0; i < items.length; i++) {
    r -= weights[i]!;
    if (r < 0) return items[i]!;
  }
  return items[items.length - 1]!;
}

export interface ReachabilityReport {
  ok: boolean;
  problems: string[];
}

/** Check a plan against every spawner invariant. Used by tests and debug. */
export function checkReachability(plans: readonly ObstaclePlan[], difficulty: Difficulty, tun: JungleDodgeTunables = TUNABLES, reach: ReachModel = REACH_MODELS[difficulty]): ReachabilityReport {
  const problems: string[] = [];
  const diff = tun.difficulties[difficulty];
  let prevDef: ObstacleDef | null = null;
  let lastCrouch: number | null = null;
  let lastAction: PlayerAction | null = null;
  let run = 0;
  plans.forEach((p, i) => {
    const def: ObstacleDef = { kind: p.kind, action: p.action, blockedLanes: p.blockedLanes, openSide: p.openSide };
    if (!leavesOpenLane(def)) problems.push("#" + p.id + " blocks all lanes");
    if (i > 0) {
      const gap = p.arriveAtMs - plans[i - 1]!.arriveAtMs;
      if (gap < diff.minGapS * 1000 - 1e-6) problems.push("#" + p.id + " gap " + gap.toFixed(0) + " < min gap");
      const need = requiredGapMs(prevDef, def, reach);
      if (gap < need - 1e-6) problems.push("#" + p.id + " gap " + gap.toFixed(0) + " < reach " + need);
    }
    if (p.kind === "crouch_gate") {
      if (lastCrouch !== null && p.arriveAtMs - lastCrouch < tun.crouchGateMinSpacingS * 1000 - 1e-6) problems.push("#" + p.id + " crouch gate too soon");
      lastCrouch = p.arriveAtMs;
    }
    run = p.action === lastAction ? run + 1 : 1;
    if (run > diff.noRepeatSameActionMoreThan) problems.push("#" + p.id + " repeats " + p.action + " " + run + " times");
    lastAction = p.action;
    if (p.arriveAtMs > diff.roundLengthS * 1000) problems.push("#" + p.id + " arrives after round end");
    prevDef = def;
  });
  return { ok: problems.length === 0, problems };
}
