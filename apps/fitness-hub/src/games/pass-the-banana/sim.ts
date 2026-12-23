import type { HurdleInputState } from "../../motion/hurdle-input.ts";
import type { StagePose } from "../../tracking/types.ts";
import { HandoffDetector, type HandoffTier, type HandoffTrigger } from "./handoff.ts";
import { ENGINEERING, RELAY_SLOTS, TUNABLES, type Difficulty, type RelaySlot } from "./tunables.ts";

export type RelayPhase = "leg" | "handoff" | "finished";
export type HandoffRecordTier = HandoffTier;

/** Poses keyed by relay slot (RL-2 maps 3P/4P slots onto the two camera slots before stepping). */
export type RelayPoses = Partial<Record<RelaySlot, StagePose | null>>;

export interface RelayInput {
  /** Per-slot cadence input (F-5 HurdleInputState). Only the active runner's input drives the leg. */
  runners: Partial<Record<RelaySlot, HurdleInputState | null>>;
  /** F-6 two-player slot poses, used for handoff detection. */
  poses?: RelayPoses;
  /** Keyboard pass (Space / Enter) during a handoff. */
  keyboardPass?: boolean;
}

export interface HandoffRecord {
  index: number;
  from: RelaySlot;
  to: RelaySlot;
  tier: HandoffTier;
  trigger: HandoffTrigger;
  durationS: number;
}

export type PassTheBananaEvent =
  | { type: "leg_started"; leg: number; runner: RelaySlot }
  | { type: "approaching_handoff"; leg: number; nextRunner: RelaySlot }
  | { type: "handoff_ready"; handoff: number; from: RelaySlot; to: RelaySlot }
  | { type: "handoff_completed"; handoff: number; from: RelaySlot; to: RelaySlot; tier: HandoffTier; trigger: HandoffTrigger; durationS: number }
  | { type: "final_stretch"; leg: number; runner: RelaySlot }
  | { type: "relay_finished"; summary: PassTheBananaSummary };

export interface PassTheBananaSummary {
  difficulty: Difficulty;
  playerCount: number;
  totalTimeSec: number;
  legsCompleted: number;
  perfectHandoffs: number;
  goodHandoffs: number;
  assistedHandoffs: number;
  score: number;
  fitPoints: number;
  completed: boolean;
  legSplitsSec: number[];
  handoffs: HandoffRecord[];
}

export interface RelayState {
  phase: RelayPhase;
  /** 1-based leg number. */
  leg: number;
  totalLegs: number;
  activeRunner: RelaySlot;
  nextRunner: RelaySlot | null;
  legDistanceM: number;
  legProgress01: number;
  teamDistanceM: number;
  teamProgress01: number;
  speedMps: number;
  speed01: number;
  burstActive: boolean;
  elapsedSec: number;
  handoffElapsedSec: number;
  /** RL-2: incoming runner's step-in dwell progress 0..1 during a handoff. */
  handoffDwell01: number;
}

export interface RelayOptions {
  difficulty?: Difficulty;
  playerCount?: number;
}

const NEUTRAL: HurdleInputState = { speed01: 0, cadenceHz: 0, justJumped: false, airborne: false, tracked: false, source: "pose" };

/** Team Fit Points from Designer's team_fit_points_formula (barriers / lunge pads are not simulated in RL-1, so those counts are 0). */
export function computeFitPoints(opts: { difficulty: Difficulty; playerCount: number; totalTimeSec: number; smoothHandoffs: number; cleanDodges?: number; lungePadHits?: number; completed: boolean }): number {
  const f = TUNABLES.fitPoints;
  if (!opts.completed) return 0;
  const target = f.targetSecondsPerPlayer * opts.playerCount;
  const timeBonus = Math.max(0, Math.round((target - opts.totalTimeSec) * f.timeBonusPerSecond));
  let pts = f.baseCompletionPerPlayer * opts.playerCount + timeBonus + f.cleanDodgePoints * (opts.cleanDodges ?? 0) + f.lungePadHitPoints * (opts.lungePadHits ?? 0) + f.smoothHandoffBonusPoints * opts.smoothHandoffs;
  if (opts.difficulty === "toddler_easy") pts = Math.max(pts, f.toddlerCheerFloorPoints);
  return pts;
}

/** Speed multiplier for the next leg after a handoff of the given tier. */
export function burstMultiplier(tier: HandoffTier, difficulty: Difficulty): number {
  const m = TUNABLES.difficulties[difficulty].lungePadSpeedMult;
  if (tier === "perfect") return m;
  if (tier === "good") return 1 + (m - 1) / 2;
  return 1;
}

export class PassTheBananaSim {
  readonly difficulty: Difficulty;
  readonly playerCount: number;
  readonly slots: RelaySlot[];
  readonly totalLegs: number;

  private phase: RelayPhase = "leg";
  private legIndex = 0;
  private legDistanceM = 0;
  private elapsedS = 0;
  private legStartS = 0;
  private speedMps = 0;
  private speed01 = 0;
  private burstMult = 1;
  private burstLeftS = 0;
  private handoffElapsedS = 0;
  private handoffDwellS = 0;
  private approachingEmitted = false;
  private finalStretchEmitted = false;
  private legsCompleted = 0;
  private readonly splits: number[] = [];
  private readonly handoffs: HandoffRecord[] = [];
  private readonly detector = new HandoffDetector();
  private readonly listeners: ((e: PassTheBananaEvent) => void)[] = [];
  private summaryCache: PassTheBananaSummary | null = null;

  constructor(opts: RelayOptions = {}) {
    this.difficulty = opts.difficulty ?? "toddler_easy";
    const pc = opts.playerCount ?? 2;
    this.playerCount = TUNABLES.supportedPlayers.includes(pc) ? pc : 2;
    this.slots = RELAY_SLOTS.slice(0, this.playerCount);
    // One leg per player. A solo player runs two legs with a self hand-off between them.
    this.totalLegs = this.playerCount === 1 ? 2 : this.playerCount;
    this.emit({ type: "leg_started", leg: 1, runner: this.runnerForLeg(0) });
  }

  on(fn: (e: PassTheBananaEvent) => void): void {
    this.listeners.push(fn);
  }

  private emit(e: PassTheBananaEvent): void {
    for (const l of this.listeners) l(e);
  }

  runnerForLeg(i: number): RelaySlot {
    return this.slots[i % this.slots.length]!;
  }

  get isOver(): boolean {
    return this.phase === "finished";
  }

  step(dtSec: number, input: RelayInput): PassTheBananaEvent[] {
    const out: PassTheBananaEvent[] = [];
    const push = (e: PassTheBananaEvent) => {
      out.push(e);
      this.emit(e);
    };
    let remaining = Math.max(0, dtSec);
    while (remaining > 1e-9 && this.phase !== "finished") {
      const dt = Math.min(ENGINEERING.maxStepS, remaining);
      remaining -= dt;
      if (this.phase === "leg") this.stepLeg(dt, input, push);
      else this.stepHandoff(dt, input, push);
    }
    return out;
  }

  private stepLeg(dt: number, input: RelayInput, push: (e: PassTheBananaEvent) => void): void {
    const d = TUNABLES.difficulties[this.difficulty];
    const runner = this.runnerForLeg(this.legIndex);
    const inp = input.runners[runner] ?? NEUTRAL;
    this.elapsedS += dt;
    const s01 = Math.min(1, Math.max(0, inp.speed01));
    this.speed01 = s01;
    let v = d.floorCreepMps + (d.maxSpeedMps - d.floorCreepMps) * s01;
    if (this.burstLeftS > 0) {
      v *= this.burstMult;
      this.burstLeftS -= dt;
    }
    v = Math.min(v, d.maxSpeedMps * Math.max(1, this.burstLeftS > -dt ? this.burstMult : 1));
    this.speedMps = v;
    this.legDistanceM += v * dt;
    const legLen = TUNABLES.legDistanceM;

    const isLast = this.legIndex === this.totalLegs - 1;
    if (!isLast && !this.approachingEmitted && this.legDistanceM / legLen >= ENGINEERING.approachingHandoffProgress01) {
      this.approachingEmitted = true;
      push({ type: "approaching_handoff", leg: this.legIndex + 1, nextRunner: this.runnerForLeg(this.legIndex + 1) });
    }
    if (isLast && !this.finalStretchEmitted && this.legDistanceM / legLen >= ENGINEERING.finalStretchProgress01) {
      this.finalStretchEmitted = true;
      push({ type: "final_stretch", leg: this.legIndex + 1, runner });
    }

    if (this.legDistanceM >= legLen) {
      this.legDistanceM = legLen;
      this.legsCompleted++;
      this.splits.push(this.elapsedS - this.legStartS);
      if (isLast) {
        this.phase = "finished";
        push({ type: "relay_finished", summary: this.summary() });
        return;
      }
      this.phase = "handoff";
      this.handoffElapsedS = 0;
      this.detector.begin();
      push({ type: "handoff_ready", handoff: this.handoffs.length + 1, from: runner, to: this.runnerForLeg(this.legIndex + 1) });
    }
  }

  private stepHandoff(dt: number, input: RelayInput, push: (e: PassTheBananaEvent) => void): void {
    const from = this.runnerForLeg(this.legIndex);
    const to = this.runnerForLeg(this.legIndex + 1);
    const poses: RelayPoses = input.poses ?? {};
    const poseOf = (s: RelaySlot) => poses[s] ?? null;
    // Solo: the same player grabs their own banana; treat their pose as both sides for step-in / wave.
    const solo = this.playerCount === 1;
    const det = this.detector.update({
      dtSec: dt,
      from: solo ? null : poseOf(from),
      to: poseOf(to),
      keyboardPass: !!input.keyboardPass,
    });
    this.handoffElapsedS = det.elapsedS;
    this.handoffDwellS = det.stepInDwellS;
    input.keyboardPass = false;
    if (!det.passed || !det.tier || !det.trigger) return;
    const rec: HandoffRecord = { index: this.handoffs.length + 1, from, to, tier: det.tier, trigger: det.trigger, durationS: det.elapsedS };
    this.handoffs.push(rec);
    push({ type: "handoff_completed", handoff: rec.index, from, to, tier: rec.tier, trigger: rec.trigger, durationS: rec.durationS });
    this.burstMult = burstMultiplier(rec.tier, this.difficulty);
    this.burstLeftS = this.burstMult > 1 ? TUNABLES.difficulties[this.difficulty].lungePadSpeedDurationS : 0;
    this.legIndex++;
    this.legDistanceM = 0;
    this.legStartS = this.elapsedS;
    this.approachingEmitted = false;
    this.phase = "leg";
    push({ type: "leg_started", leg: this.legIndex + 1, runner: this.runnerForLeg(this.legIndex) });
  }

  state(): RelayState {
    const legLen = TUNABLES.legDistanceM;
    const isLast = this.legIndex === this.totalLegs - 1;
    return {
      phase: this.phase,
      leg: Math.min(this.totalLegs, this.legIndex + 1),
      totalLegs: this.totalLegs,
      activeRunner: this.phase === "handoff" ? this.runnerForLeg(this.legIndex + 1) : this.runnerForLeg(this.legIndex),
      nextRunner: isLast ? null : this.runnerForLeg(this.legIndex + 1),
      legDistanceM: this.legDistanceM,
      legProgress01: Math.min(1, this.legDistanceM / legLen),
      teamDistanceM: this.legsCompleted * legLen + (this.phase === "leg" ? this.legDistanceM : 0),
      teamProgress01: Math.min(1, (this.legsCompleted * legLen + (this.phase === "leg" ? this.legDistanceM : 0)) / (this.totalLegs * legLen)),
      speedMps: this.phase === "leg" ? this.speedMps : 0,
      speed01: this.speed01,
      burstActive: this.burstLeftS > 0 && this.phase === "leg",
      elapsedSec: this.elapsedS,
      handoffElapsedSec: this.phase === "handoff" ? this.handoffElapsedS : 0,
      handoffDwell01: this.phase === "handoff" ? Math.min(1, this.handoffDwellS / TUNABLES.handoff.stepInDwellS) : 0,
    };
  }

  summary(): PassTheBananaSummary {
    if (this.summaryCache && this.phase === "finished") return this.summaryCache;
    const count = (t: HandoffTier) => this.handoffs.filter((h) => h.tier === t).length;
    const perfect = count("perfect");
    const good = count("good");
    const completed = this.phase === "finished";
    const fitPoints = computeFitPoints({ difficulty: this.difficulty, playerCount: this.playerCount, totalTimeSec: this.elapsedS, smoothHandoffs: perfect + good, completed });
    const s: PassTheBananaSummary = {
      difficulty: this.difficulty,
      playerCount: this.playerCount,
      totalTimeSec: this.elapsedS,
      legsCompleted: this.legsCompleted,
      perfectHandoffs: perfect,
      goodHandoffs: good,
      assistedHandoffs: count("assisted"),
      score: fitPoints,
      fitPoints,
      completed,
      legSplitsSec: [...this.splits],
      handoffs: this.handoffs.map((h) => ({ ...h })),
    };
    if (completed) this.summaryCache = s;
    return s;
  }
}
