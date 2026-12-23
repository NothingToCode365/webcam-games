import type { Container } from "pixi.js";
import type { InputMode, Scene } from "../dev.ts";
import type { StageLayers } from "../stage/ar-stage.ts";
import type { AudioDirector } from "../audio/director.ts";
import type { RoundFlow } from "../game/round-flow.ts";
import type { StagePose } from "../tracking/types.ts";
import type { LeaderboardStore } from "../progression/leaderboard.ts";

export type Difficulty = "toddler_easy" | "family_standard";

export type GameId = "obstacle-course" | "hurdle-race" | "relay" | "kickball";

/** Hub order: Obstacle Course, Hurdle Race, Relay, Kickball. */
export const GAME_IDS: readonly GameId[] = ["obstacle-course", "hurdle-race", "relay", "kickball"];

export type GameStatus = "ready" | "coming-soon";

/** Everything a game module gets from the shell when it is mounted. */
export interface GameModuleContext {
  /** Container owned by this mount; the shell clears it on unmount. Games draw here. */
  root: Container;
  /** All stage layers, for AR guides that live under the view. */
  layers: StageLayers;
  input: InputMode;
  /** ?scene= from the dev harness, or null. */
  scene: Scene | null;
  debug: boolean;
  /** Ask the shell to go back to the hub (or anywhere else). */
  exit(): void;
  /** The round flow for this visit to the game route (null outside a game). */
  flow?: () => RoundFlow | null;
  /** Shared audio facade (music, cues, ducking, mute). */
  audio?: AudioDirector;
  /** Active player's smoothed pose this frame, or null. */
  pose?: () => StagePose | null;
  /**
   * F-6: lane-locked two-player poses (left half = p1, right half = p2).
   * 1P games keep using pose().
   */
  poses?: () => { p1: StagePose | null; p2: StagePose | null };
  /** Toddler Easy (default) or Family Standard. */
  difficulty?: Difficulty;
  /** Change the shared difficulty (e.g. from the game's toggle). */
  setDifficulty?(d: Difficulty): void;
  /** Local Family Leaderboard / Fit Points store (F-8). Games record rounds through it (OC-3+). */
  progression?: LeaderboardStore;
}

/**
 * A fitness game that plugs into the hub. The shell only knows this interface,
 * so adding a game never changes the shell.
 */
export interface FitnessGameModule {
  readonly id: GameId;
  readonly title: string;
  readonly status: GameStatus;
  mount(ctx: GameModuleContext): void | Promise<void>;
  unmount(): void;
}

/** Registry of game modules, keyed by id. */
export class GameRegistry {
  private readonly modules = new Map<GameId, FitnessGameModule>();

  register(mod: FitnessGameModule): this {
    if (this.modules.has(mod.id)) throw new Error("Game already registered: " + mod.id);
    this.modules.set(mod.id, mod);
    return this;
  }

  /** Replace a registered module (placeholder -> real game when its tickets land). */
  replace(mod: FitnessGameModule): this {
    this.modules.set(mod.id, mod);
    return this;
  }

  get(id: GameId): FitnessGameModule | undefined {
    return this.modules.get(id);
  }

  has(id: GameId): boolean {
    return this.modules.has(id);
  }

  /** Registered modules in hub order. */
  list(): FitnessGameModule[] {
    return GAME_IDS.map((id) => this.modules.get(id)).filter((m): m is FitnessGameModule => m !== undefined);
  }
}
