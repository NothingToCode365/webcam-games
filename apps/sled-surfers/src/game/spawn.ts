import { RIDER, SPAWN } from "./config.ts";
import { HITBOXES } from "./collision.ts";
import { clearIntervals, worstMove, type Interval } from "./reach.ts";
import { mulberry32 } from "./rng.ts";
import { cruiseAt } from "./speed.ts";
import { TUNABLES } from "./tunables.ts";

/** Chance a pad goes before a ramp when one is ahead; tuned so ~45% of all pads sit before a ramp. */
const RAMP_PICK = 1;
/** When a pad is due but no ramp is ahead, chance to place it anyway; keeps the ramp share near 45%. */
const NONRAMP_KEEP = 0.45;

export type ObstacleKind = "pine" | "lamp_post" | "snowplow" | "ice_wall";
export type EntityKind =
  | ObstacleKind
  | "ramp"
  | "coin"
  | "gem"
  | "ice_tower"
  | "cabin"
  | "road_pine"
  | "speed_pad"
  | "heart";

export interface Entity {
  id: number;
  kind: EntityKind;
  laneX: number;
  /** Position along the run, metres. */
  s: number;
  /** Obstacle row index, for grouping; -1 otherwise. */
  row: number;
  /** Speed pad placement kind, for the placement mix. */
  padKind?: "ramp" | "coin" | "free";
  solid: boolean;
  taken: boolean;
}

export interface RowPlan {
  row: number;
  s: number;
  obstacles: Entity[];
  clear: Interval[];
}

const OBSTACLES: readonly ObstacleKind[] = ["pine", "lamp_post", "snowplow", "ice_wall"];
const SOLID = new Set<EntityKind>(OBSTACLES);

/** Fastest the rider can be travelling when it reaches s: cruise times the combined boost cap (x1.6). */
export function topSpeedAt(s: number): number {
  return cruiseAt(s) * TUNABLES.speed_model.boost_cap;
}

/** Seconds of steering a rider needs to get from anywhere in `from` into `to`. */
export function requiredGapSeconds(from: readonly Interval[], to: readonly Interval[], s: number): number {
  const steerSeconds = worstMove(from, to) / RIDER.lateralSpeed;
  let seconds = Math.max(SPAWN.minGapSeconds, SPAWN.reactionBudgetSeconds + steerSeconds + SPAWN.gapSlackSeconds);
  if (s < SPAWN.easeUntilMetres) seconds += SPAWN.easeExtraSeconds;
  return seconds;
}

/**
 * Endless course generator. Each obstacle row is placed far enough after the
 * previous one that a rider, starting anywhere the previous row allows, can
 * react and steer into a clear lane before impact, at the fastest speed it
 * could be going. Every row keeps a clear lane, and coin lines lead into the
 * next row's clear lane.
 */
export class Spawner {
  readonly entities: Entity[] = [];
  readonly rows: RowPlan[] = [];
  private readonly rand: () => number;
  private nextSceneryS = 10;
  private nextGemS: number = SPAWN.gemEveryMetres;
  private nextId = 1;

  constructor(seed: number) {
    this.rand = mulberry32(seed);
  }

  private add(kind: EntityKind, laneX: number, s: number, row = -1): Entity {
    const e: Entity = { id: this.nextId++, kind, laneX, s, row, solid: SOLID.has(kind), taken: false };
    this.entities.push(e);
    return e;
  }

  private pick<T>(items: readonly T[]): T {
    return items[Math.floor(this.rand() * items.length)]!;
  }

  private pendingGaps: [RowPlan, RowPlan][] = [];

  generateTo(distanceMetres: number): void {
    while (this.rows.length === 0 || this.rows[this.rows.length - 1]!.s < distanceMetres) {
      this.generateNextRow();
    }
    // Place pads/hearts once the rows within the ramp lookahead after the gap exist.
    const look = TUNABLES.speed_pad.spawn.ramp_lookahead_m;
    while (this.pendingGaps.length && (this.pendingGaps[0]![1].s + look <= distanceMetres || this.rows[this.rows.length - 1]!.s > this.pendingGaps[0]![1].s + look)) {
      const [a, b] = this.pendingGaps.shift()!;
      this.placeExtras(a, b);
    }
    while (this.nextSceneryS <= distanceMetres) {
      const side = this.rand() < 0.5 ? -1 : 1;
      const lane = side * (1.5 + this.rand() * 1.1);
      const roll = this.rand();
      const kind: EntityKind = roll < 0.45 ? "road_pine" : roll < 0.75 ? "ice_tower" : "cabin";
      this.add(kind, lane, this.nextSceneryS);
      if (this.rand() < 0.6) {
        const other: EntityKind = this.rand() < 0.5 ? "road_pine" : "ice_tower";
        this.add(other, -side * (1.5 + this.rand() * 1.1), this.nextSceneryS + 4);
      }
      this.nextSceneryS += SPAWN.sceneryEveryMetres * (0.7 + this.rand() * 0.6);
    }
  }

  /** Picks obstacles for a row, retrying until a wide enough clear lane remains. */
  private planObstacles(row: number, s: number): Entity[] {
    const lanes = SPAWN.lanes;
    for (let attempt = 0; attempt < 12; attempt++) {
      const freeIndex = Math.floor(this.rand() * lanes.length);
      const blockedCount = this.rand() < 0.45 ? 2 : 1;
      const candidates = [0, 1, 2].filter((i) => i !== freeIndex);
      if (blockedCount === 1) candidates.splice(Math.floor(this.rand() * 2), 1);
      const planned = candidates.map((i) => ({ kind: this.pick(OBSTACLES), laneX: lanes[i]! }));
      const clear = clearIntervals(planned, SPAWN.clearLaneMargin);
      const widest = Math.max(0, ...clear.map(([a, b]) => b - a));
      if (widest >= SPAWN.clearLaneMargin && clear.length > 0) {
        const out = planned.map((p) => this.add(p.kind, p.laneX, s, row));
        if (this.rand() < 0.18) this.add("ramp", lanes[freeIndex]!, s, row);
        return out;
      }
    }
    // Fallback: one thin lamp post on a side lane.
    return [this.add("lamp_post", lanes[0]!, s, row)];
  }

  private generateNextRow(): void {
    const row = this.rows.length;
    const prev = this.rows[row - 1];
    const prevClear: Interval[] = prev ? prev.clear : [[0, 0]];
    const prevS = prev ? prev.s : 0;

    // Plan obstacles at a provisional position, then place the row using them.
    const provisionalS = prev ? prevS + 1 : SPAWN.firstRowMetres;
    const obstacles = this.planObstacles(row, provisionalS);
    const clear = clearIntervals(obstacles, SPAWN.clearLaneMargin);

    let s: number;
    if (!prev) {
      // First row: far enough for a boosted rider (x1.6) starting anywhere to react and reach the clear lane.
      const need = requiredGapSeconds([[RIDER.minLaneX, RIDER.maxLaneX]], clear, 0) * topSpeedAt(0);
      s = Math.max(SPAWN.firstRowMetres, need);
    } else {
      // Solve gap = seconds × topSpeed(prevS + gap) by iteration; speed only rises.
      let gap = SPAWN.minGapSeconds * topSpeedAt(prevS);
      for (let i = 0; i < 6; i++) {
        gap = requiredGapSeconds(prevClear, clear, prevS + gap) * topSpeedAt(prevS + gap);
      }
      // Depth of the obstacles also eats into the gap.
      const depth = Math.max(...obstacles.map((o) => HITBOXES[o.kind].depthMetres), 0);
      s = prevS + gap + depth;
    }
    for (const o of obstacles) o.s = s;
    for (const e of this.entities) if (e.row === row) e.s = s;

    this.rows.push({ row, s, obstacles, clear });
    if (prev) {
      this.placeCoins(prev, this.rows[row]!);
      this.pendingGaps.push([prev, this.rows[row]!]);
    }
  }

  private nextPadS: number = TUNABLES.speed_pad.spawn.first_after_m;
  private nextHeartS: number = TUNABLES.lives.heart_pickup.first_after_m;
  private padHistory: number[] = [];

  /**
   * Speed pads and hearts go between two rows. They never change reachability:
   * they sit in the lane the coin line uses (clear at the next row), or, before a
   * ramp, in the ramp's lane (also clear at its row). They never overlap an obstacle
   * or ramp, and never sit within 15 m behind an obstacle in the same lane.
   */
  private placeExtras(prev: RowPlan, next: RowPlan): void {
    const coinLane = this.safestLane(next.clear);
    const between = (s: number): boolean => s > prev.s + 4 && s < next.s - 4;
    const safe = (lane: number, s: number): boolean => {
      for (const e of this.entities) {
        if (e.kind === "speed_pad" || e.kind === "heart" || e.kind === "coin" || e.kind === "gem") continue;
        if (Math.abs(e.laneX - lane) > 0.45) continue;
        if (Math.abs(e.s - s) < 4) return false;
        if (e.solid && s > e.s && s - e.s < TUNABLES.speed_pad.spawn.min_gap_behind_obstacle_same_lane_m + 4) return false;
      }
      return true;
    };
    let padPlaced = false;
    let continue_skip = false;
    let pendingKind: "ramp" | "coin" | "free" = "coin";
    if (next.s >= this.nextPadS) {
      const [lo, hi] = TUNABLES.speed_pad.spawn.spacing_range_m;
      const recent = this.padHistory.filter((p) => next.s - p < 400).length;
      continue_skip = false;
      if (recent < TUNABLES.speed_pad.spawn.max_per_400m) {
        const [b0, b1] = TUNABLES.speed_pad.spawn.before_ramp_m;
        // A ramp whose "before ramp" spot (25-40 m ahead of the pad) lies inside this gap.
        const ramp = this.entities
          .filter((e) => e.kind === "ramp" && e.s - b1 > prev.s + 4 && e.s - b0 < next.s - 4)
          .sort((a, b) => a.s - b.s)[0];
        if (!ramp && this.rand() >= NONRAMP_KEEP) { continue_skip = true; }
        let lane = coinLane;
        let s = (prev.s + next.s) / 2;
        let padKind: "ramp" | "coin" | "free" = "coin";
        let roll = this.rand();
        const wRamp = TUNABLES.speed_pad.spawn.weight_before_ramp_same_lane;
        const wCoin = TUNABLES.speed_pad.spawn.weight_on_coin_line;
        const rampFits = Boolean(ramp) && true;
        // No ramp ahead: split between coin line (35) and free lane (20) by their weights.
        if (!rampFits) roll = this.rand() < wCoin / (1 - wRamp) ? 0 : 1;
        if (rampFits && ramp && roll < RAMP_PICK) {
          lane = ramp.laneX;
          s = ramp.s - (b0 + this.rand() * (b1 - b0));
          padKind = "ramp";
        } else if (rampFits ? roll >= RAMP_PICK + (1 - RAMP_PICK) * (wCoin / (1 - wRamp)) : roll >= 1) {
          const lanes = TUNABLES.speed_pad.spawn.lanes.filter((l) => Math.abs(l - coinLane) > 0.3 && next.clear.some(([a, b]) => l >= a && l <= b));
          if (lanes.length) {
            lane = lanes[Math.floor(this.rand() * lanes.length)]!;
            padKind = "free";
          }
        } else {
          const coins = this.entities.filter((e) => e.kind === "coin" && e.s > prev.s + 4 && e.s < next.s - 4);
          if (coins.length) {
            const c = coins[Math.floor(coins.length / 2)]!;
            lane = c.laneX;
            s = c.s;
          }
        }
        pendingKind = padKind;
        if (!continue_skip && between(s) && s >= TUNABLES.speed_pad.spawn.first_after_m && safe(lane, s)) {
          // Pads on a coin line replace one coin.
          const coin = this.entities.find((e) => e.kind === "coin" && !e.taken && Math.abs(e.s - s) < 3 && Math.abs(e.laneX - lane) < 0.3);
          if (coin) coin.taken = true, this.remove(coin);
          this.add("speed_pad", lane, s).padKind = pendingKind;
          this.padHistory.push(s);
          padPlaced = true;
          this.nextPadS = s + lo + this.rand() * (hi - lo);
        }
      }
      if (!padPlaced && this.nextPadS < prev.s) this.nextPadS = next.s;
    }
    if (next.s >= this.nextHeartS && !padPlaced) {
      const s = (prev.s + next.s) / 2 + 3;
      if (between(s) && s >= TUNABLES.lives.heart_pickup.first_after_m && safe(coinLane, s)) {
        this.add("heart", coinLane, s);
        this.nextHeartS = s + TUNABLES.lives.heart_pickup.avg_spacing_m * (0.85 + this.rand() * 0.3);
      }
    }
  }

  private remove(e: Entity): void {
    const i = this.entities.indexOf(e);
    if (i >= 0) this.entities.splice(i, 1);
  }

  /** Middle of the widest clear interval. */
  private safestLane(clear: readonly Interval[]): number {
    let best = clear[0] ?? [0, 0];
    for (const iv of clear) if (iv[1] - iv[0] > best[1] - best[0]) best = iv;
    return (best[0] + best[1]) / 2;
  }

  /** Coin line between two rows, in a lane that is clear at the next row. */
  private placeCoins(prev: RowPlan, next: RowPlan): void {
    const lane = this.safestLane(next.clear);
    const count = SPAWN.coinLineMin + Math.floor(this.rand() * (SPAWN.coinLineMax - SPAWN.coinLineMin + 1));
    const span = next.s - prev.s;
    const spacing = Math.min(SPAWN.coinSpacingMetres, Math.max(1.5, (span - 12) / count));
    const start = prev.s + 6;
    let last = start;
    for (let i = 0; i < count; i++) {
      const cs = start + i * spacing;
      if (cs > next.s - 5) break;
      this.add("coin", lane, cs);
      last = cs;
    }
    if (next.s >= this.nextGemS) {
      const gs = Math.min(last + spacing, next.s - 4);
      if (gs > prev.s + 3) {
        this.add("gem", lane, gs);
        this.nextGemS += SPAWN.gemEveryMetres * (0.85 + this.rand() * 0.3);
      }
    }
  }
}
