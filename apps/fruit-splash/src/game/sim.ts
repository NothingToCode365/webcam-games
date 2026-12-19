import type { HandFrame, HandId, SliceSegment } from "../tracking/types.ts";
import { segmentHitsCircle } from "./collision.ts";
import { gravityProfile, halfGone, splitHalves, stepHalf, stepProjectile, type Body, type GravityProfile, type Half } from "./physics.ts";
import { Rng } from "./rng.ts";
import { nextWaveDelayMs, pickFruit, planLaunch, planWave } from "./spawn.ts";
import { TUNABLES, entityRadius, starfruitRules, type EntityKind, type FruitKind, type ModeId, type Tunables } from "./tunables.ts";

export interface Entity extends Body {
  id: number;
  kind: EntityKind;
  radius: number;
  /** Set once sliced or (boot) hit; no longer collides. */
  done: boolean;
}

export interface HalfEntity extends Half {
  id: number;
  kind: EntityKind;
}

export type SimEvent =
  | { type: "wave_spawned"; kinds: EntityKind[]; shower: boolean }
  | { type: "fruit_sliced"; id: number; kind: FruitKind; points: number; x: number; y: number; angleRad: number; handId: HandId; comboCount: number }
  | { type: "fruit_missed"; id: number; kind: FruitKind }
  | { type: "starfruit_frenzy_started"; durationMs: number }
  | { type: "starfruit_frenzy_ended" }
  | { type: "hazard_hit"; id: number; penalty: number; scoreAfter: number; callout: string; wobbleMs: number; x: number; y: number; handId: HandId }
  | { type: "combo_scored"; count: number; bonus: number; callout: string; x: number; y: number }
  | { type: "round_over"; score: number; fruitsSliced: number; maxCombo: number };

/**
 * Highest centre a sliced half may reach (px). Half sprites reach up to ~135 px above
 * their centre (pineapple crown, rotated), and the Arcade timer ring ends near y 164,
 * so 300 keeps every half below the ring and the Fruit Shower banner.
 */
export const HALF_CEILING_Y = 300;

export type SimPhase = "playing" | "round_over";

export interface SimOptions {
  mode: ModeId;
  seed?: number;
  tunables?: Tunables;
  /** Disable automatic spawning (tests place entities directly). */
  autoSpawn?: boolean;
}

interface ComboSlice {
  t: number;
  x: number;
  y: number;
}

export class FruitSplashSim {
  readonly mode: ModeId;
  readonly tunables: Tunables;
  private readonly rng: Rng;
  private readonly autoSpawn: boolean;
  private readonly g: GravityProfile;

  phase: SimPhase = "playing";
  /** Simulation clock, ms since start. */
  timeMs = 0;
  score = 0;
  fruitsSliced = 0;
  maxCombo = 0;
  entities: Entity[] = [];
  halves: HalfEntity[] = [];
  showerRemainingMs = 0;

  private nextId = 1;
  private waveTimerMs: number;
  private showerTimerMs = 0;
  private toddlerSlicesSinceStar = 0;
  private toddlerStarfruitDue = false;
  /** Toddler: a starfruit has spawned and is waiting to be sliced or to fall away. */
  private toddlerStarfruitOut = false;
  private spawnedTotal = 0;
  private combo: ComboSlice[] = [];
  private misses = 0;

  constructor(opts: SimOptions) {
    this.mode = opts.mode;
    this.tunables = opts.tunables ?? TUNABLES;
    this.rng = new Rng(opts.seed ?? 1);
    this.autoSpawn = opts.autoSpawn ?? true;
    this.g = gravityProfile(this.tunables.physics[this.mode]);
    this.waveTimerMs = 600; // short lead-in before the first wave
  }

  get showerActive(): boolean {
    return this.showerRemainingMs > 0;
  }

  get spawned(): number {
    return this.spawnedTotal;
  }

  get fruitMisses(): number {
    return this.misses;
  }

  get remainingMs(): number {
    if (this.mode !== "arcade_60s") return Infinity;
    return Math.max(0, this.tunables.modes.arcade_60s.duration_s * 1000 - this.timeMs);
  }

  get elapsedS(): number {
    return this.timeMs / 1000;
  }

  /** Adds an entity directly (tests, or scripted moments). */
  addEntity(kind: EntityKind, x: number, y: number, vx = 0, vy = 0, spin = 0): Entity {
    const e: Entity = { id: this.nextId++, kind, x, y, vx, vy, rotation: 0, spin, radius: entityRadius(kind, this.mode, this.tunables), done: false };
    this.entities.push(e);
    this.spawnedTotal++;
    return e;
  }

  private spawnPlan(kind: EntityKind): void {
    const p = planLaunch(this.rng, kind, this.mode, this.tunables);
    this.addEntity(kind, p.x, p.y, p.vx, p.vy, p.spin);
  }

  private airborneCount(): number {
    return this.entities.filter((e) => !e.done).length;
  }

  private spawnWave(events: SimEvent[]): void {
    const max = this.tunables.physics[this.mode].max_simultaneous_fruits;
    const slots = max - this.airborneCount();
    if (slots <= 0) return;
    const wave = planWave(
      this.rng,
      {
        mode: this.mode,
        elapsedS: this.elapsedS,
        showerActive: this.showerActive,
        starfruitAirborne: this.entities.some((e) => !e.done && e.kind === "starfruit"),
        toddlerStarfruitDue: this.toddlerStarfruitDue,
      },
      slots,
      this.tunables,
    );
    if (wave.toddlerStarfruitUsed) {
      this.toddlerStarfruitDue = false;
      this.toddlerStarfruitOut = true;
    }
    for (const k of wave.kinds) this.spawnPlan(k);
    if (wave.kinds.length) events.push({ type: "wave_spawned", kinds: wave.kinds, shower: false });
  }

  /** Advances the simulation by dtMs with the hand slices from this frame. */
  step(dtMs: number, frame?: Pick<HandFrame, "segments"> | null): SimEvent[] {
    const events: SimEvent[] = [];
    if (this.phase !== "playing" || dtMs <= 0) return events;
    const t = this.tunables;

    // Arcade clock: clamp the step so the round ends exactly at the duration.
    let dt = dtMs;
    if (this.mode === "arcade_60s") dt = Math.min(dt, this.remainingMs);
    const stepEnd = this.timeMs + dt;

    // Spawning
    if (this.autoSpawn) {
      if (this.showerActive) {
        this.showerTimerMs -= dt;
        const max = t.physics[this.mode].max_simultaneous_fruits;
        while (this.showerTimerMs <= 0) {
          if (this.airborneCount() < max) this.spawnPlan(pickFruit(this.rng, t));
          this.showerTimerMs += starfruitRules(t).showerSpawnIntervalMs;
        }
      } else {
        this.waveTimerMs -= dt;
        while (this.waveTimerMs <= 0) {
          this.spawnWave(events);
          this.waveTimerMs += nextWaveDelayMs(this.rng, this.mode, (this.remainingMs - dt) / 1000, t);
        }
      }
    }

    // Physics
    for (const e of this.entities) stepProjectile(e, dt, this.g);
    for (const h of this.halves) stepHalf(h, dt, this.g.gravity);
    // Top ceiling: sliced halves can be thrown upward and would otherwise slide behind
    // the Fruit Shower banner or the Arcade timer ring. Stop them at the HUD strip.
    for (const h of this.halves) {
      if (h.y < HALF_CEILING_Y && h.vy < 0) {
        h.y = HALF_CEILING_Y;
        h.vy = 0;
      }
    }

    // Slices
    if (frame) {
      for (const seg of frame.segments) this.applySegment(seg, stepEnd, events);
    }

    // Misses: unsliced fruit falls back below the spawn line.
    const floor = t.stage.playfield_spawn_y_px + 60;
    for (const e of this.entities) {
      if (!e.done && e.vy > 0 && e.y > floor) {
        e.done = true;
        if (e.kind !== "boot") {
          this.misses++;
          if (e.kind === "starfruit" && this.mode === "toddler_endless") {
            this.toddlerStarfruitOut = false;
            this.toddlerStarfruitDue = true;
          }
          events.push({ type: "fruit_missed", id: e.id, kind: e.kind });
        }
      }
    }
    this.entities = this.entities.filter((e) => !e.done);
    this.halves = this.halves.filter((h) => !halfGone(h));

    // Combo window expiry (arcade)
    this.flushCombo(stepEnd, events, false);

    // Shower timer
    if (this.showerActive) {
      this.showerRemainingMs -= dt;
      if (this.showerRemainingMs <= 0) {
        this.showerRemainingMs = 0;
        this.waveTimerMs = nextWaveDelayMs(this.rng, this.mode, this.remainingMs / 1000, t);
        events.push({ type: "starfruit_frenzy_ended" });
      }
    }

    this.timeMs = stepEnd;

    if (this.mode === "arcade_60s" && this.remainingMs <= 0) {
      this.flushCombo(stepEnd, events, true);
      this.phase = "round_over";
      events.push({ type: "round_over", score: this.score, fruitsSliced: this.fruitsSliced, maxCombo: this.maxCombo });
    }
    return events;
  }

  private applySegment(seg: SliceSegment, nowMs: number, events: SimEvent[]): void {
    // Starfruit first, so fruits sliced in the same swipe count toward the next cycle, not the old one.
    const order = [...this.entities].sort((a, b) => Number(b.kind === "starfruit") - Number(a.kind === "starfruit"));
    for (const e of order) {
      if (e.done) continue;
      const hit = segmentHitsCircle(seg, e);
      if (!hit.hit) continue;
      e.done = true;
      if (e.kind === "boot") {
        const b = this.tunables.modes.arcade_60s.hazard_stinky_boot;
        this.score = Math.max(b.min_score_floor, this.score + b.score_penalty);
        events.push({
          type: "hazard_hit", id: e.id, penalty: b.score_penalty, scoreAfter: this.score,
          callout: b.hit_callout, wobbleMs: b.hit_wobble_ms, x: e.x, y: e.y, handId: seg.handId,
        });
        continue;
      }
      const kind = e.kind;
      const points = this.tunables.fruits[kind].points;
      this.score += points;
      this.fruitsSliced++;
      for (const h of splitHalves(e, hit.angleRad)) this.halves.push({ ...h, id: this.nextId++, kind });

      let comboCount = 1;
      if (this.mode === "arcade_60s") {
        this.flushCombo(nowMs, events, false);
        this.combo.push({ t: nowMs, x: e.x, y: e.y });
        comboCount = this.combo.length;
        this.maxCombo = Math.max(this.maxCombo, comboCount);
      }
      events.push({ type: "fruit_sliced", id: e.id, kind, points, x: e.x, y: e.y, angleRad: hit.angleRad, handId: seg.handId, comboCount });

      if (kind === "starfruit") {
        this.showerRemainingMs = starfruitRules(this.tunables).showerDurationMs;
        this.showerTimerMs = 0;
        events.push({ type: "starfruit_frenzy_started", durationMs: this.showerRemainingMs });
      } else if (this.mode === "toddler_endless" && !this.toddlerStarfruitDue && !this.toddlerStarfruitOut && !this.showerActive) {
        this.toddlerSlicesSinceStar++;
        if (this.toddlerSlicesSinceStar >= starfruitRules(this.tunables).triggerEveryNSlicesToddler) {
          this.toddlerSlicesSinceStar = 0;
          this.toddlerStarfruitDue = true;
        }
      }
      if (kind === "starfruit" && this.mode === "toddler_endless") {
        this.toddlerSlicesSinceStar = 0;
        this.toddlerStarfruitOut = false;
      }
    }
    this.entities = this.entities.filter((e) => !e.done);
  }

  /** Scores the pending combo once its rolling window has closed (or force at round end). */
  private flushCombo(nowMs: number, events: SimEvent[], force: boolean): void {
    if (this.mode !== "arcade_60s" || this.combo.length === 0) return;
    const c = this.tunables.modes.arcade_60s.combo;
    const last = this.combo[this.combo.length - 1]!;
    if (!force && nowMs - last.t <= c.window_ms) return;
    const count = this.combo.length;
    if (count >= c.min_fruits) {
      const bonus = c.bonus_per_fruit * count;
      this.score += bonus;
      const key = String(Math.min(count, 5));
      const callout = count >= 5 ? c.callouts["5"]!.replace("x5", "x" + count) : (c.callouts[key] ?? c.callouts["5"]!);
      const x = this.combo.reduce((s, p) => s + p.x, 0) / count;
      const y = this.combo.reduce((s, p) => s + p.y, 0) / count;
      events.push({ type: "combo_scored", count, bonus, callout, x, y });
    }
    this.combo = [];
  }
}
