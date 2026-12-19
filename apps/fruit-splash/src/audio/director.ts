import type { SimEvent } from "../game/sim.ts";
import { TUNABLES, type FruitKind } from "../game/tunables.ts";
import { dbToGain } from "./duck.ts";

export type BgmTrack = "bgm_title_loop" | "bgm_gameplay_loop";

export type AudioCue =
  | { type: "sfx"; id: string; volume?: number }
  | { type: "bgm"; track: BgmTrack }
  | { type: "duck"; db: number }
  | { type: "unduck" };

export const ROUND_OVER_DUCK_DB: number = (TUNABLES as unknown as { audio: { duck_bgm_on_round_over_db: number } }).audio.duck_bgm_on_round_over_db;
export const FRENZY_DUCK_DB: number = (TUNABLES as unknown as { audio: { duck_bgm_on_frenzy_db: number } }).audio.duck_bgm_on_frenzy_db;

export function sliceSfxFor(kind: FruitKind): string {
  return TUNABLES.fruits[kind].sfx;
}

/** Pure mapping from game events to audio cues. */
export function cuesForSimEvent(e: SimEvent): AudioCue[] {
  switch (e.type) {
    case "fruit_sliced":
      return [{ type: "sfx", id: sliceSfxFor(e.kind) }];
    case "starfruit_frenzy_started":
      return [{ type: "duck", db: FRENZY_DUCK_DB }];
    case "starfruit_frenzy_ended":
      return [{ type: "unduck" }];
    case "hazard_hit":
      return [{ type: "sfx", id: "sfx_hazard_boing" }];
    case "combo_scored":
      return [{ type: "sfx", id: "sfx_combo_chime" }];
    case "round_over":
      return [{ type: "duck", db: ROUND_OVER_DUCK_DB }, { type: "sfx", id: "sfx_round_over" }];
    default:
      return [];
  }
}

export function bgmForScreen(screen: "title" | "toddler" | "arcade" | "roundover"): BgmTrack {
  return screen === "title" ? "bgm_title_loop" : "bgm_gameplay_loop";
}

/** Minimal surface the director needs from the engine. */
export interface DirectorEngine {
  play(id: string, opts?: { volume?: number; rate?: number }): void;
  loop(id: string, gain: number): { setGain(v: number, smoothingMs: number): void; stop(fadeMs: number): void } | null;
  setMusicDuck(gain: number, lowpassHz: number): void;
}

/** Applies cues: SFX, BGM crossfade between loops, music ducking. */
export class AudioDirector {
  private bgm: { track: BgmTrack; handle: { setGain(v: number, smoothingMs: number): void; stop(fadeMs: number): void } } | null = null;
  private wanted: BgmTrack | null = null;
  private ducked = false;
  private lastSwoosh = 0;
  private readonly engine: DirectorEngine;

  constructor(engine: DirectorEngine) {
    this.engine = engine;
  }

  get currentBgm(): BgmTrack | null {
    return this.bgm?.track ?? null;
  }

  get isDucked(): boolean {
    return this.ducked;
  }

  apply(cues: readonly AudioCue[]): void {
    for (const c of cues) {
      if (c.type === "sfx") this.engine.play(c.id, c.volume !== undefined ? { volume: c.volume } : {});
      else if (c.type === "bgm") this.playBgm(c.track);
      else if (c.type === "duck") {
        this.ducked = true;
        this.engine.setMusicDuck(dbToGain(c.db), 20000);
      } else if (c.type === "unduck") {
        this.ducked = false;
        this.engine.setMusicDuck(1, 20000);
      }
    }
  }

  simEvents(events: readonly SimEvent[]): void {
    for (const e of events) this.apply(cuesForSimEvent(e));
  }

  playBgm(track: BgmTrack): void {
    this.wanted = track;
    if (this.bgm?.track === track) return;
    const handle = this.engine.loop(track, 1);
    if (!handle) return; // not loaded yet; retry later
    this.bgm?.handle.stop(400);
    this.bgm = { track, handle };
  }

  /** Call periodically: starts the wanted BGM once its buffer has loaded. */
  ensureBgm(): void {
    if (this.wanted && this.bgm?.track !== this.wanted) this.playBgm(this.wanted);
  }

  /** Timer warning tick. */
  tick(): void {
    this.engine.play("sfx_timer_tick");
  }

  uiTap(): void {
    this.engine.play("sfx_ui_tap");
  }

  /** Hand trail swoosh, rate-limited and alternating between the two variants. */
  swoosh(nowMs: number): void {
    if (nowMs - this.lastSwoosh < 220) return;
    this.lastSwoosh = nowMs;
    this.engine.play(Math.floor(nowMs / 220) % 2 === 0 ? "sfx_swoosh_a" : "sfx_swoosh_b");
  }
}
