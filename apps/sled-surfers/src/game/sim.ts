import { PROJECTION, SPAWN, SPEED } from "./config.ts";
import { hitsRider, isDirectHit, type BonkKindOf } from "./collision.ts";
import { followCamera } from "./rider.ts";
import { integrateLane } from "./rider.ts";
import { Score } from "./score.ts";
import { Spawner, type Entity, type EntityKind } from "./spawn.ts";
import { SpeedModel } from "./speed.ts";
import { Lives } from "./lives.ts";
import { RIDER, STEERING } from "./config.ts";
import { TUNABLES } from "./tunables.ts";

export type SimEvent =
  | { type: "coin" | "gem"; entity: Entity }
  | { type: "bonk"; entity: Entity; kind: BonkKindOf; direct?: boolean }
  | { type: "ramp"; entity: Entity }
  | { type: "newBest" }
  | { type: "lifeLost"; lives: number; lastLife: boolean; gameOver: boolean }
  | { type: "heart"; entity: Entity }
  | { type: "pad"; entity: Entity }
  | { type: "land"; clean: boolean; entity: null };

const SOLID_BONK = new Set<EntityKind>(["pine", "lamp_post", "snowplow", "ice_wall"]);

/** Pure endless-run simulation. No Pixi, no DOM. */
export class Simulation {
  readonly seed: number;
  spawner: Spawner;
  score: Score;
  speed = new SpeedModel();
  laneX = 0;
  cameraLaneX = 0;
  distance = 0;
  /** Remaining air time after a ramp, ms. */
  airMs = 0;
  /** Invulnerable/ignore collisions briefly after a bonk so one obstacle hits once. */
  private bonkCooldownMs = 0;
  readonly lives = new Lives();
  /** Tilt at the current frame, degrees, for clean landings. */
  tiltDeg = 0;
  gameOver = false;

  constructor(seed: number = SPAWN.seed, best = 0) {
    this.seed = seed;
    this.spawner = new Spawner(seed);
    this.score = new Score(best);
  }

  get entities(): Entity[] {
    return this.spawner.entities;
  }

  get airborne(): boolean {
    return this.airMs > 0;
  }

  /**
   * steer -1..1, dtMs real frame time, timeScale from tracking loss.
   */
  update(steer: number, dtMs: number, timeScale: number, tiltDeg = 0): SimEvent[] {
    this.tiltDeg = tiltDeg;
    const events: SimEvent[] = [];
    const dt = (dtMs / 1000) * timeScale;
    if (dt <= 0) return events;

    this.laneX = integrateLane(this.laneX, steer, dt);
    this.cameraLaneX = followCamera(this.cameraLaneX, this.laneX, dt, PROJECTION.cameraLagSeconds);
    this.speed.update(dt, this.distance);
    const moved = this.speed.travelSpeed * dt;
    const prev = this.distance;
    this.distance += moved;
    const wasBest = this.score.newBest;
    this.score.advance(moved);
    if (!wasBest && this.score.newBest) events.push({ type: "newBest" });

    this.airMs = Math.max(0, this.airMs - dt * 1000);
    this.bonkCooldownMs = Math.max(0, this.bonkCooldownMs - dt * 1000);
    this.lives.update(dtMs * timeScale);
    const wasAir = this.airborne;
    this.speed.airborne = this.airborne;

    this.spawner.generateTo(this.distance + SPAWN.generateAheadMetres);

    for (const e of this.spawner.entities) {
      if (e.taken) continue;
      // Passed-through check: object lies between previous and current position (with depth slack).
      const crossed = e.s >= prev - 3 && e.s <= this.distance + 0.5;
      if (!crossed) continue;
      if (e.kind === "coin" || e.kind === "gem") {
        if (this.airborne && e.kind === "coin" ? false : hitsRider(e, this.laneX, e.s, true) || hitsRider(e, this.laneX, this.distance, true)) {
          e.taken = true;
          this.score.collect(e.kind);
          events.push({ type: e.kind, entity: e });
        }
      } else if (e.kind === "heart") {
        if (this.lives.count < TUNABLES.lives.heart_pickup.cap && (hitsRider(e, this.laneX, e.s, true) || hitsRider(e, this.laneX, this.distance, true))) {
          e.taken = true;
          this.lives.heart();
          events.push({ type: "heart", entity: e });
        }
      } else if (e.kind === "speed_pad") {
        const margin = TUNABLES.speed_pad.hit_lane_margin;
        const half = TUNABLES.speed_pad.footprint.lane_width / 2;
        if (!this.airborne && Math.abs(e.laneX - this.laneX) < half + margin + RIDER.halfWidthLane * 0) {
          e.taken = true;
          this.speed.pad();
          events.push({ type: "pad", entity: e });
        }
      } else if (e.kind === "ramp") {
        if (hitsRider(e, this.laneX, this.distance, false)) {
          e.taken = true;
          this.airMs = SPEED.airMs;
          this.speed.airborne = true;
          events.push({ type: "ramp", entity: e });
        }
      } else if (SOLID_BONK.has(e.kind)) {
        if (this.airborne || this.bonkCooldownMs > 0 || this.lives.invulnerable) continue;
        if (hitsRider(e, this.laneX, this.distance, false) || hitsRider(e, this.laneX, e.s, false) && Math.abs(e.s - this.distance) < 1.5) {
          e.taken = true;
          const kind = e.kind as BonkKindOf;
          const direct = isDirectHit(e, this.laneX);
          this.speed.bonk(kind);
          this.bonkCooldownMs = 600;
          // Push the rider away from the obstacle a little.
          const dir = this.laneX >= e.laneX ? 1 : -1;
          this.laneX = integrateLane(this.laneX, dir * 0.6, 0.25);
          events.push({ type: "bonk", entity: e, kind, direct });
          const life = direct ? this.lives.loseLife() : { lostLife: false, gameOver: false, lastLife: false };
          if (direct) this.speed.boosts.cancel();
          if (life.lostLife) {
            events.push({ type: "lifeLost", lives: this.lives.count, lastLife: life.lastLife, gameOver: life.gameOver });
            if (life.gameOver) this.gameOver = true;
          }
        }
      }
    }

    this.speed.airborne = this.airborne;
    if (wasAir && !this.airborne) {
      const clean = Math.abs(this.tiltDeg) < STEERING.deadZoneDeg;
      this.speed.landing(clean);
      events.push({ type: "land", clean, entity: null });
    }

    // Drop entities well behind the camera.
    const cutoff = this.distance - 4;
    if (this.spawner.entities.length > 400) {
      const kept = this.spawner.entities.filter((e) => e.s > cutoff);
      this.spawner.entities.length = 0;
      this.spawner.entities.push(...kept);
    }
    return events;
  }

  reset(best = this.score.best): void {
    this.spawner = new Spawner(this.seed);
    this.score = new Score(best);
    this.speed.reset();
    this.laneX = 0;
    this.cameraLaneX = 0;
    this.distance = 0;
    this.airMs = 0;
    this.bonkCooldownMs = 0;
    this.lives.reset();
    this.gameOver = false;
  }
}
