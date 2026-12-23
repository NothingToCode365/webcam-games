import manifest from "../../public/audio/manifest.json";
import { AUDIO } from "../game/config.ts";

export type AudioEvent =
  | { type: "coin" }
  | { type: "gem" }
  | { type: "bonk"; kind: "pine" | "lamp_post" | "snowplow" | "ice_wall" }
  | { type: "ramp" }
  | { type: "land" }
  | { type: "newBest" }
  | { type: "go" }
  | { type: "pause" }
  | { type: "resume" }
  | { type: "armsLost" }
  | { type: "slowmo" }
  | { type: "armsFound" }
  | { type: "charge" }
  | { type: "chargeCancel" }
  | { type: "steerSwish" }
  | { type: "fullLock" }
  | { type: "warnTick" }
  | { type: "nearMiss" }
  | { type: "unlock" }
  | { type: "lifeLost" }
  | { type: "lastLife" }
  | { type: "heart" }
  | { type: "gameOver" }
  | { type: "playAgain" }
  | { type: "landBoost" }
  | { type: "landBoostClean" }
  | { type: "pad" }
  | { type: "accelWhoosh" };

export interface SoundCue {
  id: string;
  volume: number;
}

const SOUNDS = manifest.sounds as Record<string, { default_volume: number }>;

export function volumeOf(id: string): number {
  return SOUNDS[id]?.default_volume ?? 1;
}

const MAP: Record<Exclude<AudioEvent["type"], "coin" | "bonk">, string> = {
  gem: "sfx_gem",
  ramp: "sfx_ramp_launch",
  land: "sfx_land",
  newBest: "sfx_new_best",
  go: "sfx_go_sting",
  pause: "sfx_pause_in",
  resume: "sfx_pause_out",
  armsLost: "sfx_tracking_lost",
  slowmo: "sfx_slowmo_in",
  armsFound: "sfx_tracking_found",
  charge: "sfx_start_charge",
  chargeCancel: "sfx_start_cancel",
  steerSwish: "sfx_steer_swish",
  fullLock: "sfx_full_lock",
  warnTick: "sfx_warn_tick",
  nearMiss: "sfx_near_miss",
  unlock: "sfx_ui_confirm",
  lifeLost: "sfx_life_lost",
  lastLife: "sfx_last_life",
  heart: "sfx_heart_pickup",
  gameOver: "sfx_game_over",
  playAgain: "sfx_play_again",
  landBoost: "sfx_land_boost",
  landBoostClean: "sfx_land_boost_clean",
  pad: "sfx_speed_pad",
  accelWhoosh: "sfx_accel_whoosh",
};

/** Game event to a sound id and its manifest volume. Coins are handled by CoinCombo. */
export function soundForEvent(ev: AudioEvent): SoundCue | null {
  let id: string;
  if (ev.type === "coin") id = "sfx_coin_1";
  else if (ev.type === "bonk") id = ev.kind === "snowplow" ? "sfx_bump_big" : "sfx_bump";
  else id = MAP[ev.type];
  if (!id) return null;
  return { id, volume: volumeOf(id) };
}

/** Coins in a line step up sfx_coin_1..4 when each comes within 700 ms of the last. */
export class CoinCombo {
  private step = 0;
  private lastMs: number | null = null;

  next(nowMs: number): string {
    if (this.lastMs !== null && nowMs - this.lastMs <= AUDIO.coinComboWindowMs) this.step = Math.min(4, this.step + 1);
    else this.step = 1;
    this.lastMs = nowMs;
    return `sfx_coin_${this.step}`;
  }
}
