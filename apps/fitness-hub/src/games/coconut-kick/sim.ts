import type { KickInputState } from "../../motion/kick-input.ts";
import type { KickFoot } from "../../motion/kick.ts";
import { Rng } from "../bouncy-hurdles/rng.ts";
import { ENGINEERING, TUNABLES, type Difficulty, type TargetType } from "./tunables.ts";

export type BallPhase = "rolling" | "strike_zone" | "kicked_in_flight";

export interface BallState {
  id: number;
  phase: BallPhase;
  golden: boolean;
  /** Tee position on the floor (strike zone). */
  teeX: number;
  teeY: number;
  /** Current drawn position. */
  x: number;
  y: number;
  /** Flight progress 0 (action line) -> 1 (target field). */
  depth: number;
  /** Arc height above the straight flight line, px. */
  heightY: number;
  scale: number;
}

export interface TargetState {
  id: number;
  type: TargetType;
  x: number;
  y: number;
  radiusPx: number;
  points: number;
}

export interface CoconutKickInput {
  kick: Pick<KickInputState, "justKicked" | "aimDir" | "power01" | "foot"> | null;
}

export type CoconutKickEvent =
  | { type: "ball_ready"; ballId: number; golden: boolean; teeX: number }
  | { type: "ball_teed"; ballId: number; golden: boolean }
  | { type: "kick_launched"; ballId: number; foot: KickFoot | null; power01: number; aimDir: number; aimAssisted: boolean; targetId: number | null; golden: boolean; flightTimeS: number }
  | { type: "target_hit"; ballId: number; targetId: number; targetType: TargetType; points: number; basePoints: number; multiplier: number; streak: number; isGolden: boolean; x: number; y: number }
  | { type: "kick_miss"; ballId: number; golden: boolean }
  | { type: "streak_milestone"; streak: number; multiplier: number; badgeText: string }
  | { type: "streak_reset"; streak: number }
  | { type: "finale_started" }
  | { type: "round_over"; summary: CoconutKickSummary };

export interface CoconutKickSummary {
  difficulty: Difficulty;
  score: number;
  kicksLanded: number;
  kicksAttempted: number;
  goldenHits: number;
  bestStreak: number;
  bonusTargetCleared: boolean;
  fitPoints: number;
  completed: boolean;
  elapsedSec: number;
}

export interface CoconutKickState {
  elapsedSec: number;
  remainingSec: number;
  finale: boolean;
  score: number;
  streak: number;
  multiplier: number;
  over: boolean;
}

export interface CoconutKickOptions {
  difficulty?: Difficulty;
  seed?: number;
  roundDurationS?: number;
}

interface Ball extends BallState {
  rollT: number;
  flightT: number;
  flightTimeS: number;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  arcPx: number;
  targetId: number | null;
  aimAssisted: boolean;
  launchAngle: number;
}

interface Target extends TargetState {
  baseX: number;
  baseY: number;
  phase: number;
  dir: number;
  alive: boolean;
}

const DEG = Math.PI / 180;

/** Multiplier for a streak from Designer's combo_thresholds (highest reached). */
export function comboMultiplier(streak: number): number {
  let m = 1;
  for (const c of TUNABLES.scoring.comboThresholds) if (streak >= c.streak) m = c.multiplier;
  return m;
}

/** fit_points = base_completion_fp + floor(score / score_divisor) + kicks_landed * per_kick_fp + (bonus_hit ? bonus_target_clear_fp : 0) */
export function computeFitPoints(score: number, kicksLanded: number, bonusHit: boolean, completed: boolean): number {
  const f = TUNABLES.fitPoints;
  return (completed ? f.baseCompletionFp : 0) + Math.floor(score / f.scoreDivisor) + kicksLanded * f.perKickFp + (bonusHit ? f.bonusTargetClearFp : 0);
}

export class CoconutKickSim {
  readonly difficulty: Difficulty;
  readonly seed: number;
  readonly roundDurationS: number;
  private readonly rng: Rng;
  private readonly tier;
  private balls: Ball[] = [];
  private targets: Target[] = [];
  private respawns: { t: number; type: TargetType | null }[] = [];
  private nextBallId = 1;
  private nextTargetId = 1;
  private elapsed = 0;
  private score = 0;
  private streak = 0;
  private lastHitAt = -Infinity;
  private bestStreak = 0;
  private kicksAttempted = 0;
  private kicksLanded = 0;
  private goldenHits = 0;
  private bonusCleared = false;
  private finale = false;
  private finaleGoldenPending = false;
  private over = false;
  private pending: CoconutKickEvent[] = [];

  constructor(opts: CoconutKickOptions = {}) {
    this.difficulty = opts.difficulty ?? "toddler_easy";
    this.seed = opts.seed ?? 1;
    this.roundDurationS = opts.roundDurationS ?? TUNABLES.roundDurationS;
    this.rng = new Rng(this.seed);
    this.tier = TUNABLES.difficulties[this.difficulty];
    for (let i = 0; i < this.tier.maxSimultaneousTargets; i++) this.spawnTarget(null);
    for (let i = 0; i < this.tier.maxActiveBalls; i++) this.teeBall();
  }

  get isOver(): boolean {
    return this.over;
  }

  state(): CoconutKickState {
    return {
      elapsedSec: this.elapsed,
      remainingSec: Math.max(0, this.roundDurationS - this.elapsed),
      finale: this.finale,
      score: this.score,
      streak: this.streak,
      multiplier: comboMultiplier(this.streak),
      over: this.over,
    };
  }

  ballsState(): BallState[] {
    return this.balls.map((b) => ({ id: b.id, phase: b.phase, golden: b.golden, teeX: b.teeX, teeY: b.teeY, x: b.x, y: b.y, depth: b.depth, heightY: b.heightY, scale: b.scale }));
  }

  targetsState(): TargetState[] {
    return this.targets.filter((t) => t.alive).map((t) => ({ id: t.id, type: t.type, x: t.x, y: t.y, radiusPx: t.radiusPx, points: t.points }));
  }

  summary(completed = this.over): CoconutKickSummary {
    return {
      difficulty: this.difficulty,
      score: this.score,
      kicksLanded: this.kicksLanded,
      kicksAttempted: this.kicksAttempted,
      goldenHits: this.goldenHits,
      bestStreak: this.bestStreak,
      bonusTargetCleared: this.bonusCleared,
      fitPoints: computeFitPoints(this.score, this.kicksLanded, this.bonusCleared, completed),
      completed,
      elapsedSec: this.elapsed,
    };
  }

  /** Test hook: replace targets with a fixed layout. */
  setTargetsForTest(list: { type: TargetType; x: number; y: number }[]): void {
    this.targets = [];
    this.respawns = [];
    for (const t of list) {
      const tt = TUNABLES.targets[t.type];
      this.targets.push({ id: this.nextTargetId++, type: t.type, x: t.x, y: t.y, baseX: t.x, baseY: t.y, radiusPx: tt.baseRadiusPx * this.tier.targetScale[t.type], points: tt.points, phase: 0, dir: 0, alive: true });
    }
  }

  step(dtS: number, input: CoconutKickInput): CoconutKickEvent[] {
    const out: CoconutKickEvent[] = this.pending;
    this.pending = [];
    if (this.over) return out;
    let remaining = Math.max(0, dtS);
    let kick = input.kick?.justKicked ? input.kick : null;
    do {
      const h = Math.min(ENGINEERING.maxStepS, remaining);
      this.advance(h, kick, out);
      kick = null; // a kick is consumed on the first sub-step
      remaining -= h;
      if (this.over) break;
    } while (remaining > 1e-9);
    return out;
  }

  private advance(h: number, kick: CoconutKickInput["kick"], out: CoconutKickEvent[]): void {
    this.elapsed += h;
    const remainingS = this.roundDurationS - this.elapsed;
    if (!this.finale && remainingS <= TUNABLES.bonusFinaleStartRemainingS) this.startFinale(out);

    // combo window expiry
    if (this.streak > 0 && this.elapsed - this.lastHitAt > TUNABLES.scoring.comboWindowS) {
      const prev = this.streak;
      this.streak = 0;
      out.push({ type: "streak_reset", streak: prev });
    }

    this.updateTargets(h);
    if (this.goldRespawnS !== null) {
      this.goldRespawnS -= h;
      if (this.goldRespawnS <= 0) {
        this.goldRespawnS = null;
        const g = this.targets.find((t) => t.type === "gold_bonus");
        if (g) g.alive = true;
      }
    }
    for (const r of this.respawns) r.t -= h;
    const due = this.respawns.filter((r) => r.t <= 0);
    this.respawns = this.respawns.filter((r) => r.t > 0);
    for (const r of due) {
      if (this.targets.filter((t) => t.alive && t.type !== "gold_bonus").length < this.tier.maxSimultaneousTargets) this.spawnTarget(r.type);
    }

    for (const b of this.balls) this.updateBall(b, h, out);

    if (kick) this.tryKick(kick, out);

    // remove finished flights and tee replacements
    const finished = this.balls.filter((b) => b.phase === "kicked_in_flight" && b.flightT >= b.flightTimeS - 1e-9);
    if (finished.length) {
      this.balls = this.balls.filter((b) => !finished.includes(b));
      for (let i = 0; i < finished.length; i++) this.teeBall(out);
    }

    if (this.elapsed >= this.roundDurationS - 1e-9) {
      this.elapsed = this.roundDurationS;
      this.over = true;
      out.push({ type: "round_over", summary: this.summary(true) });
    }
  }

  private startFinale(out: CoconutKickEvent[]): void {
    this.finale = true;
    out.push({ type: "finale_started" });
    const g = TUNABLES.targets.gold_bonus;
    if (!this.targets.some((t) => t.alive && t.type === "gold_bonus")) {
      const [x, y] = g.spawnPosPx!;
      this.targets.push({ id: this.nextTargetId++, type: "gold_bonus", x, y, baseX: x, baseY: y, radiusPx: g.baseRadiusPx * this.tier.targetScale.gold_bonus, points: g.points, phase: 0, dir: 1, alive: true });
    }
    if (TUNABLES.ball.goldenBallGuaranteedInFinale) {
      const waiting = this.balls.find((b) => b.phase !== "kicked_in_flight" && !b.golden);
      if (waiting) waiting.golden = true;
      else this.finaleGoldenPending = true;
    }
  }

  // ---- targets ----
  private spawnTarget(prefer: TargetType | null): void {
    let type: TargetType = prefer ?? (this.rng.chance(ENGINEERING.movingTargetShare) ? "moving" : "standard");
    if (type === "gold_bonus") type = "standard";
    const tt = TUNABLES.targets[type];
    const air = TUNABLES.targetAirspace;
    const radius = tt.baseRadiusPx * this.tier.targetScale[type];
    let x = 960;
    let y = 380;
    for (let attempt = 0; attempt < 20; attempt++) {
      x = this.rng.range(air.xMin + radius, air.xMax - radius);
      const yr = tt.spawnYRangePx!;
      y = this.rng.range(yr[0], yr[1]);
      const clash = this.targets.some((t) => t.alive && Math.hypot(t.baseX - x, t.baseY - y) < ENGINEERING.minTargetSpacingPx);
      if (!clash) break;
    }
    this.targets.push({ id: this.nextTargetId++, type, x, y, baseX: x, baseY: y, radiusPx: radius, points: tt.points, phase: this.rng.range(0, Math.PI * 2), dir: this.rng.chance(0.5) ? 1 : -1, alive: true });
  }

  private updateTargets(h: number): void {
    this.targets = this.targets.filter((t) => t.alive);
    for (const t of this.targets) {
      const tt = TUNABLES.targets[t.type];
      if (t.type === "gold_bonus") {
        t.phase += (Math.PI * 2 * h) / tt.hoverPeriodS!;
        t.x = t.baseX + Math.sin(t.phase) * tt.hoverXAmplitudePx!;
        t.y = t.baseY + Math.sin(t.phase * 2) * tt.hoverYAmplitudePx!;
        continue;
      }
      t.phase += (Math.PI * 2 * h) / tt.bobPeriodS!;
      t.y = t.baseY + Math.sin(t.phase) * tt.bobAmplitudePx;
      if (t.type === "moving") {
        const [lo, hi] = tt.patrolXRangePx!;
        t.baseX += t.dir * this.tier.movingTargetSpeedPxS * h;
        if (t.baseX < lo) {
          t.baseX = lo;
          t.dir = 1;
        } else if (t.baseX > hi) {
          t.baseX = hi;
          t.dir = -1;
        }
        t.x = t.baseX;
      }
    }
  }

  // ---- balls ----
  private teeBall(out?: CoconutKickEvent[]): void {
    const slot = ENGINEERING.teeX.find((x) => !this.balls.some((b) => b.phase !== "kicked_in_flight" && b.teeX === x)) ?? ENGINEERING.teeX[0]!;
    const finale = this.finale;
    const golden = this.finaleGoldenPending || (finale && TUNABLES.ball.goldenBallGuaranteedInFinale) || this.rng.chance(TUNABLES.ball.goldenBallSpawnChance);
    this.finaleGoldenPending = false;
    const b: Ball = {
      id: this.nextBallId++,
      phase: "rolling",
      golden,
      teeX: slot,
      teeY: TUNABLES.ball.floorBounceYPx,
      x: slot,
      y: TUNABLES.ball.floorBounceYPx,
      depth: 0,
      heightY: 0,
      scale: this.tier.ballScale,
      rollT: 0,
      flightT: 0,
      flightTimeS: 0,
      fromX: slot,
      fromY: TUNABLES.ball.floorBounceYPx,
      toX: slot,
      toY: 0,
      arcPx: 0,
      targetId: null,
      aimAssisted: false,
      launchAngle: 0,
    };
    this.balls.push(b);
    out?.push({ type: "ball_teed", ballId: b.id, golden });
  }

  private bounceY(b: Ball): number {
    // idle bounce between apex and floor
    const period = 2 * Math.sqrt((2 * TUNABLES.ball.maxBounceHeightPx) / TUNABLES.ball.gravityPxS2);
    const ph = ((b.rollT + b.id * 0.37) % period) / period;
    const tri = 1 - Math.abs(2 * ph - 1); // 0..1..0
    return TUNABLES.ball.floorBounceYPx - TUNABLES.ball.maxBounceHeightPx * (1 - (1 - tri) * (1 - tri));
  }

  private updateBall(b: Ball, h: number, out: CoconutKickEvent[]): void {
    if (b.phase === "rolling") {
      b.rollT += h;
      const p = Math.min(1, b.rollT / ENGINEERING.ballRollInS);
      b.x = b.teeX;
      b.y = this.bounceY(b);
      if (p >= 1) {
        b.phase = "strike_zone";
        out.push({ type: "ball_ready", ballId: b.id, golden: b.golden, teeX: b.teeX });
      }
      return;
    }
    if (b.phase === "strike_zone") {
      b.rollT += h;
      b.x = b.teeX;
      b.y = this.bounceY(b);
      return;
    }
    // flight
    b.flightT = Math.min(b.flightTimeS, b.flightT + h);
    const d = b.flightTimeS > 0 ? b.flightT / b.flightTimeS : 1;
    b.depth = d;
    b.x = b.fromX + (b.toX - b.fromX) * d;
    b.heightY = b.arcPx * 4 * d * (1 - d);
    b.y = b.fromY + (b.toY - b.fromY) * d - b.heightY;
    b.scale = this.tier.ballScale * (1 - 0.28 * d);
    if (d >= 1 - 1e-9) this.resolveFlight(b, out);
  }

  private resolveFlight(b: Ball, out: CoconutKickEvent[]): void {
    // swept check: target at arrival, forgiving radius (target + ball + kick hitbox fraction)
    const ballR = ENGINEERING.ballRadiusPx * this.tier.ballScale;
    let hit: Target | null = null;
    let bestD = Infinity;
    for (const t of this.targets) {
      if (!t.alive) continue;
      const dd = Math.hypot(t.x - b.toX, t.y - b.toY);
      if (dd <= t.radiusPx + ballR && dd < bestD) {
        hit = t;
        bestD = dd;
      }
    }
    if (!hit) {
      out.push({ type: "kick_miss", ballId: b.id, golden: b.golden });
      if (this.streak > 0) {
        const prev = this.streak;
        this.streak = 0;
        out.push({ type: "streak_reset", streak: prev });
      }
      return;
    }
    this.kicksLanded++;
    this.streak++;
    this.lastHitAt = this.elapsed;
    this.bestStreak = Math.max(this.bestStreak, this.streak);
    const mult = comboMultiplier(this.streak);
    const goldenMult = b.golden ? TUNABLES.ball.goldenBallMultiplier : 1;
    const points = Math.round(hit.points * goldenMult * mult);
    this.score += points;
    if (b.golden) this.goldenHits++;
    if (hit.type === "gold_bonus") this.bonusCleared = true;
    out.push({ type: "target_hit", ballId: b.id, targetId: hit.id, targetType: hit.type, points, basePoints: hit.points, multiplier: mult * goldenMult, streak: this.streak, isGolden: b.golden, x: hit.x, y: hit.y });
    const ms = TUNABLES.scoring.comboThresholds.find((c) => c.streak === this.streak);
    if (ms) out.push({ type: "streak_milestone", streak: this.streak, multiplier: ms.multiplier, badgeText: ms.badgeText });
    if (hit.type === "gold_bonus") {
      // golden bonus target re-appears after the respawn delay while the finale lasts
      hit.alive = false;
      this.goldRespawnS = this.tier.targetRespawnDelayS;
    } else {
      hit.alive = false;
      this.respawns.push({ t: this.tier.targetRespawnDelayS, type: null });
    }
  }

  private goldRespawnS: number | null = null;

  private tryKick(kick: NonNullable<CoconutKickInput["kick"]>, out: CoconutKickEvent[]): void {
    const ready = this.balls.filter((b) => b.phase === "strike_zone");
    this.kicksAttempted++;
    if (ready.length === 0) return; // swung with no kickable ball: no penalty
    // kick the ball on the side of the aim, else the oldest
    const aim = Math.max(-1, Math.min(1, kick.aimDir || 0));
    let b = ready[0]!;
    if (ready.length > 1) {
      const sorted = [...ready].sort((p, q) => p.teeX - q.teeX);
      b = aim < -0.33 ? sorted[0]! : aim > 0.33 ? sorted[sorted.length - 1]! : ready[0]!;
    }
    const power = Math.max(0, Math.min(1, kick.power01 || 0));
    const angle0 = aim * ENGINEERING.maxKickAngleDeg * DEG;

    // aim assist: nearest valid target within the cone around the kicked direction
    const cone = this.tier.aimAssistConeDeg * DEG;
    let bestT: Target | null = null;
    let bestGap = Infinity;
    let bestAng = 0;
    const ft = TUNABLES.ball.flightTimeToTargetS;
    const flightGuess = ft.max - (ft.max - ft.min) * power;
    for (const t of this.targets) {
      if (!t.alive) continue;
      const px = t.type === "moving" ? t.x + t.dir * this.tier.movingTargetSpeedPxS * flightGuess : t.x;
      const ang = Math.atan2(px - b.teeX, b.teeY - t.y);
      const gap = Math.abs(ang - angle0);
      const reach = cone;
      if (gap <= reach && gap < bestGap) {
        bestGap = gap;
        bestT = t;
        bestAng = ang;
      }
    }
    let angle = angle0;
    if (bestT) angle = angle0 + (bestAng - angle0) * this.tier.aimAssistStrength;

    const ls = TUNABLES.ball.kickLaunchSpeedPxS;
    void ls;
    const flightTimeS = flightGuess;
    b.phase = "kicked_in_flight";
    b.flightT = 0;
    b.flightTimeS = flightTimeS;
    b.fromX = b.teeX;
    b.fromY = b.teeY;
    b.launchAngle = angle;
    b.aimAssisted = !!bestT;
    b.targetId = bestT ? bestT.id : null;
    // endpoint: along the (assist-blended) angle at the depth of the assisted target,
    // otherwise at the top of the target airspace. Hits are evaluated on arrival.
    const planeY = bestT ? bestT.y : TUNABLES.targetAirspace.yMin;
    const dist = Math.max(1, b.teeY - planeY);
    b.toX = Math.max(0, Math.min(TUNABLES.designFrame[0], b.teeX + Math.tan(angle) * dist));
    b.toY = planeY;
    const speed = ls.min + (ls.max - ls.min) * power;
    b.arcPx = Math.min(260, 90 + speed * 0.08);
    b.depth = 0;
    out.push({ type: "kick_launched", ballId: b.id, foot: kick.foot ?? null, power01: power, aimDir: aim, aimAssisted: !!bestT, targetId: bestT?.id ?? null, golden: b.golden, flightTimeS });
  }
}
