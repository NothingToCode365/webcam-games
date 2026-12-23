import { AUDIO } from "../game/config.ts";
import type { Phase } from "../game/flow.ts";
import { DuckMixer } from "./duck.ts";
import { CoinCombo, soundForEvent, volumeOf } from "./mapping.ts";
import { carveParams, intensityGain, speed01, windGain } from "./speed-mix.ts";
import type { AudioEngine, LoopHandle } from "./engine.ts";

export interface FrameAudio {
  phase: Phase;
  prevPhase: Phase;
  startProgress: number;
  prevStartProgress: number;
  dtMs: number;
  nowMs: number;
  mph: number;
  steer: number;
  zone: string;
  lost: boolean;
  slowmo: boolean;
  events: readonly ({ type: "coin" | "gem" | "ramp" | "newBest" } | { type: "bonk"; kind: "pine" | "lamp_post" | "snowplow" | "ice_wall"; direct?: boolean })[];
  landed: boolean;
  nearMiss: boolean;
  /** New gameplay events this frame. */
  extra?: readonly ("lifeLost" | "lastLife" | "heart" | "gameOver" | "pad" | "landBoost" | "landBoostClean" | "accelWhoosh")[];
  /** True when this run started from the Run over card. */
  playAgain?: boolean;
}

/** Turns per-frame game state into sound calls. Holds only audio state. */
export class AudioDirector {
  private readonly engine: AudioEngine;
  private readonly duck = new DuckMixer();
  private readonly combo = new CoinCombo();
  private title: LoopHandle | null = null;
  private gameplay: LoopHandle[] = [];
  private stem: LoopHandle | null = null;
  private carve: LoopHandle | null = null;
  private wind: LoopHandle | null = null;
  private charging = false;
  private lastSwish = -1e9;
  private wasLeaning = false;
  private wasFull = false;
  private lastWarn = -1e9;
  private wasLost = false;
  private wasSlow = false;
  started = false;
  private later: { id: Parameters<AudioDirector["cue"]>[0]; atMs: number }[] = [];
  private lastWhoosh = -1e9;

  constructor(engine: AudioEngine) {
    this.engine = engine;
  }

  private cue(ev: Parameters<typeof soundForEvent>[0], rate?: number): void {
    const c = soundForEvent(ev);
    if (c) this.engine.play(c.id, rate ? { volume: c.volume, rate } : { volume: c.volume });
  }

  /** Called once audio is loaded; starts title music if allowed. */
  begin(): void {
    this.started = true;
    this.title = this.engine.loop("bgm_title_loop", volumeOf("bgm_title_loop"));
  }

  unlocked(): void {
    this.cue({ type: "unlock" });
  }

  private startRun(playAgain = false): void {
    this.cue({ type: playAgain ? "playAgain" : "go" });
    this.title?.stop(AUDIO.crossfadeMs);
    this.title = null;
    const handles = this.engine.startLocked(
      ["bgm_gameplay_loop", "bgm_gameplay_intensity_stem"],
      [volumeOf("bgm_gameplay_loop"), 0],
    );
    this.gameplay = handles;
    this.stem = handles[1] ?? null;
    this.carve = this.engine.loop("sfx_snow_carve_loop", 0.2);
    this.wind = this.engine.loop("sfx_wind_loop", 0);
  }

  private stopRun(): void {
    for (const h of this.gameplay) h.stop(500);
    this.gameplay = [];
    this.stem = null;
    this.carve?.stop(400);
    this.wind?.stop(400);
    this.carve = null;
    this.wind = null;
  }

  frame(f: FrameAudio): void {
    if (!this.started) return;
    for (const l of this.later.filter((l) => l.atMs <= f.nowMs)) this.cue(l.id);
    this.later = this.later.filter((l) => l.atMs > f.nowMs);
    const entered = f.phase !== f.prevPhase;

    // start hold charge on title and resume hold while paused
    if (f.phase === "title" || f.phase === "paused" || f.phase === "gameover") {
      if (!this.charging && f.startProgress > 0 && f.prevStartProgress === 0) {
        this.charging = true;
        this.cue({ type: "charge" });
      }
      if (this.charging && f.startProgress === 0 && f.prevStartProgress > 0) {
        this.charging = false;
        this.cue({ type: "chargeCancel" });
      }
    }

    if (entered) {
      this.charging = false;
      this.duck.setGameOver(f.phase === "gameover");
      if (f.phase === "playing" && f.prevPhase !== "paused") this.startRun(f.playAgain || f.prevPhase === "gameover");
      else if (f.phase === "gameover") {
        this.cue({ type: "gameOver" });
      }
      else if (f.phase === "playing" && f.prevPhase === "paused") this.cue({ type: "resume" });
      else if (f.phase === "paused") this.cue({ type: "pause" });
      else if (f.phase === "title" || f.phase === "crashed") {
        if (this.gameplay.length) this.stopRun();
        if (f.phase === "title" && !this.title) this.title = this.engine.loop("bgm_title_loop", volumeOf("bgm_title_loop"));
      }
    }

    for (const ev of f.events) {
      if (ev.type === "coin") {
        this.engine.play(this.combo.next(f.nowMs), { volume: volumeOf("sfx_coin_1") });
      } else if (ev.type === "bonk") {
        // A direct hit on any obstacle costs a heart: sfx_bump_big, then sfx_life_lost.
        if (ev.direct) this.cue({ type: "bonk", kind: "snowplow" });
        else this.cue(ev);
        if (ev.kind === "snowplow" || ev.direct) this.duck.trigger("bigBonk", 300);
      } else if (ev.type === "newBest") {
        this.cue(ev);
        this.duck.trigger("newBest", 1800);
      } else {
        this.cue(ev);
      }
    }
    const extra = f.extra ?? [];
    if (f.landed && !extra.includes("landBoost") && !extra.includes("landBoostClean")) this.cue({ type: "land" });
    for (const e of extra) {
      if (e === "lifeLost") this.later.push({ id: { type: "lifeLost" }, atMs: f.nowMs + 120 });
      else if (e === "accelWhoosh") {
        if (f.nowMs - this.lastWhoosh >= 600) {
          this.lastWhoosh = f.nowMs;
          this.cue({ type: "accelWhoosh" });
        }
      } else this.cue({ type: e });
    }
    if (f.nearMiss) this.cue({ type: "nearMiss" });

    if (f.phase === "playing") {
      const leaning = Math.abs(f.steer) >= 0.35;
      if (leaning && !this.wasLeaning && f.nowMs - this.lastSwish >= AUDIO.steerSwishCooldownMs) {
        this.lastSwish = f.nowMs;
        this.cue({ type: "steerSwish" }, 0.94 + Math.random() * 0.12);
      }
      this.wasLeaning = leaning;
      const full = f.zone === "full";
      if (full && !this.wasFull) this.cue({ type: "fullLock" });
      this.wasFull = full;
      if (f.zone === "over" && f.nowMs - this.lastWarn >= AUDIO.warnTickMs) {
        this.lastWarn = f.nowMs;
        this.cue({ type: "warnTick" });
      }
      if (f.lost && !this.wasLost) this.cue({ type: "armsLost" });
      if (!f.lost && this.wasLost) this.cue({ type: "armsFound" });
      this.wasLost = f.lost;
      if (f.slowmo && !this.wasSlow) this.cue({ type: "slowmo" });
      this.wasSlow = f.slowmo;

      const s = speed01(f.mph);
      this.stem?.setGain(intensityGain(s), AUDIO.intensitySmoothingMs);
      const carve = carveParams(s, f.steer);
      this.carve?.setGain(carve.volume, AUDIO.carveSmoothingMs);
      this.carve?.setRate(carve.rate);
      this.wind?.setGain(windGain(s), AUDIO.intensitySmoothingMs);
    }

    this.duck.setPaused(f.phase === "paused");
    this.duck.setSlowmo(f.phase === "playing" && f.slowmo);
    this.duck.update(f.dtMs);
    this.engine.setMusicDuck(this.duck.musicGain, this.duck.lowpassHz);
    this.engine.setAmbienceDuck(this.duck.ambienceGain);
  }
}

