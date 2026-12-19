import { DuckMixer } from "./duck.ts";
import type { AudioEngine, LoopHandle } from "./engine.ts";
import { CUE_SOUNDS, isCueName, type CueName } from "./cues.ts";
import { UnlockState, isMuteKey } from "./unlock.ts";

export interface PlayRecord {
  cue: string;
  sound: string;
  played: boolean;
}

/**
 * Shared audio facade used by the hub and all mini-games.
 * - cue(name): plays a standard cue or any loaded sound id; missing sounds are a silent no-op.
 * - music(id): loops a music track on the music bus.
 * - named holds and timed ducks on music/ambience.
 * - unlock on the first user gesture; M toggles mute.
 */
export class AudioDirector {
  readonly engine: AudioEngine;
  readonly duck = new DuckMixer();
  readonly unlock: UnlockState;
  private musicHandle: LoopHandle | null = null;
  private musicId: string | null = null;
  /** Cues requested, for tests and debug. */
  readonly history: PlayRecord[] = [];

  constructor(engine: AudioEngine) {
    this.engine = engine;
    this.unlock = new UnlockState(engine.contextState);
    engine.onStateChange((s) => this.unlock.contextState(s));
  }

  /** Call from any keydown / pointerdown / tap handler. */
  gesture(): void {
    this.unlock.gesture();
    void this.engine.resume();
  }

  /** Returns true when the key was the mute key and mute was toggled. */
  key(key: string): boolean {
    if (!isMuteKey(key)) return false;
    this.engine.setMuted(!this.engine.isMuted);
    return true;
  }

  get muted(): boolean {
    return this.engine.isMuted;
  }

  /**
   * Play a standard cue or a raw sound id. Returns true if a sound was actually played.
   * countdown_tick only sounds for step "3" (see CUE_SOUNDS).
   */
  cue(name: CueName | string, opts: { volume?: number; step?: string } = {}): boolean {
    const sound = isCueName(name) ? CUE_SOUNDS[name] : name;
    let played = false;
    const silentTick = name === "countdown_tick" && opts.step !== undefined && opts.step !== "3";
    if (!silentTick && this.engine.loaded.includes(sound)) {
      this.engine.play(sound, opts.volume !== undefined ? { volume: opts.volume } : {});
      played = true;
    }
    this.history.push({ cue: name, sound, played });
    if (this.history.length > 200) this.history.shift();
    return played;
  }

  /** Start (or switch to) a looping music track. No-op if the track is not loaded. */
  music(id: string | null, gain = 1): void {
    if (id === this.musicId) return;
    this.musicHandle?.stop(400);
    this.musicHandle = null;
    this.musicId = id;
    if (id) this.musicHandle = this.engine.loop(id, gain);
  }

  holdDuck(name: string, musicDb: number, opts?: { ambienceDb?: number; lowpassHz?: number }): void {
    this.duck.hold(name, musicDb, opts);
  }

  releaseDuck(name: string): void {
    this.duck.releaseHold(name);
  }

  timedDuck(db: number, durationMs: number, releaseMs?: number): void {
    this.duck.trigger(db, durationMs, releaseMs);
  }

  /** Advance ducking and apply it to the engine. */
  update(dtMs: number): void {
    this.duck.update(dtMs);
    this.engine.setMusicDuck(this.duck.musicGain, this.duck.lowpassHz);
    this.engine.setAmbienceDuck(this.duck.ambienceGain);
  }
}

/** Minimal in-memory engine for tests. */
export class FakeAudioEngine implements AudioEngine {
  state = "suspended";
  muted = false;
  loadedIds: string[] = [];
  plays: string[] = [];
  loops: string[] = [];
  musicDuck: [number, number] | null = null;
  ambienceDuck: number | null = null;
  resumed = 0;
  private listeners: ((s: string) => void)[] = [];

  async load(): Promise<void> {}
  get contextState(): string { return this.state; }
  async resume(): Promise<void> { this.resumed++; this.state = "running"; for (const l of this.listeners) l(this.state); }
  onStateChange(cb: (state: string) => void): void { this.listeners.push(cb); }
  play(id: string): void { this.plays.push(id); }
  loop(id: string): LoopHandle | null {
    if (!this.loadedIds.includes(id)) return null;
    this.loops.push(id);
    return { setGain() {}, setRate() {}, stop() {} };
  }
  startLocked(): LoopHandle[] { return []; }
  setMusicDuck(gain: number, lowpassHz: number): void { this.musicDuck = [gain, lowpassHz]; }
  setAmbienceDuck(gain: number): void { this.ambienceDuck = gain; }
  setMuted(m: boolean): void { this.muted = m; }
  get isMuted(): boolean { return this.muted; }
  get loaded(): readonly string[] { return this.loadedIds; }
}
