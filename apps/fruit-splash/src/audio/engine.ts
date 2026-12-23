import { sound } from "@pixi/sound";
import { detectOpus, pickSource, type Bus, type SoundSpec } from "./sources.ts";

export interface LoopHandle {
  setGain(v: number, smoothingMs: number): void;
  setRate(r: number): void;
  stop(fadeMs: number): void;
}

export interface BusLevels {
  music: number;
  sfx: number;
  ambience: number;
}

/** Thin audio interface. Game logic never touches it; main.ts translates events into calls. */
export interface AudioEngine {
  load(sounds?: readonly SoundSpec[]): Promise<void>;
  readonly contextState: string;
  resume(): Promise<void>;
  onStateChange(cb: (state: string) => void): void;
  play(id: string, opts?: { volume?: number; rate?: number }): void;
  loop(id: string, gain: number): LoopHandle | null;
  /** Starts loops sample-locked at one audio-context time. */
  startLocked(ids: readonly string[], gains: readonly number[]): LoopHandle[];
  setMusicDuck(gain: number, lowpassHz: number): void;
  setAmbienceDuck(gain: number): void;
  setMuted(m: boolean): void;
  readonly isMuted: boolean;
  readonly loaded: readonly string[];
}

class WebLoop implements LoopHandle {
  readonly source: AudioBufferSourceNode;
  readonly gain: GainNode;
  private readonly ctx: AudioContext;
  constructor(ctx: AudioContext, buffer: AudioBuffer, dest: AudioNode, initialGain: number, startAt: number) {
    this.ctx = ctx;
    this.source = ctx.createBufferSource();
    this.source.buffer = buffer;
    this.source.loop = true;
    this.source.loopStart = 0;
    this.source.loopEnd = buffer.duration;
    this.gain = ctx.createGain();
    this.gain.gain.value = initialGain;
    this.source.connect(this.gain).connect(dest);
    this.source.start(startAt);
  }
  setGain(v: number, smoothingMs: number): void {
    this.gain.gain.setTargetAtTime(v, this.ctx.currentTime, Math.max(0.005, smoothingMs / 3000));
  }
  setRate(r: number): void {
    this.source.playbackRate.setTargetAtTime(r, this.ctx.currentTime, 0.05);
  }
  stop(fadeMs: number): void {
    const now = this.ctx.currentTime;
    this.gain.gain.cancelScheduledValues(now);
    this.gain.gain.setTargetAtTime(0, now, Math.max(0.005, fadeMs / 3000));
    try {
      this.source.stop(now + fadeMs / 1000 + 0.1);
    } catch {
      /* already stopped */
    }
  }
}

/**
 * Web Audio engine on @pixi/sound's context.
 * Graph: music -> lowpass -> musicDuck -+
 *        ambience --------> ambDuck  --+-> master (mute) -> destination
 *        sfx one-shots ----------------+
 * FS-1 ships with no sounds; FS-4 passes the Fruit Splash kit to load().
 */
export class PixiSoundEngine implements AudioEngine {
  private readonly buffers = new Map<string, AudioBuffer>();
  private readonly specs = new Map<string, SoundSpec>();
  private readonly opus = detectOpus();
  private readonly levels: BusLevels;
  private musicIn!: GainNode;
  private musicFilter!: BiquadFilterNode;
  private musicDuck!: GainNode;
  private ambIn!: GainNode;
  private ambDuck!: GainNode;
  private master!: GainNode;
  private muted = false;
  private ready = false;

  constructor(levels: BusLevels = { music: 1, sfx: 1, ambience: 1 }) {
    this.levels = levels;
  }

  private get ctx(): AudioContext {
    return (sound.context as unknown as { audioContext: AudioContext }).audioContext;
  }

  get contextState(): string {
    try {
      return this.ctx.state;
    } catch {
      return "suspended";
    }
  }

  get loaded(): readonly string[] {
    return [...this.buffers.keys()];
  }

  async load(sounds: readonly SoundSpec[] = []): Promise<void> {
    const ctx = this.ctx;
    if (!this.ready) {
      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 1;
      this.master.connect(ctx.destination);
      this.musicIn = ctx.createGain();
      this.musicFilter = ctx.createBiquadFilter();
      this.musicFilter.type = "lowpass";
      this.musicFilter.frequency.value = 20000;
      this.musicDuck = ctx.createGain();
      this.musicDuck.gain.value = this.levels.music;
      this.musicIn.connect(this.musicFilter).connect(this.musicDuck).connect(this.master);
      this.ambIn = ctx.createGain();
      this.ambDuck = ctx.createGain();
      this.ambDuck.gain.value = this.levels.ambience;
      this.ambIn.connect(this.ambDuck).connect(this.master);
      this.ready = true;
    }
    await Promise.all(
      sounds.map(async (s) => {
        this.specs.set(s.id, s);
        const url = pickSource(s.id, s.loop, this.opus);
        try {
          const res = await fetch(url);
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          this.buffers.set(s.id, await ctx.decodeAudioData(await res.arrayBuffer()));
        } catch (error) {
          console.warn(`Audio ${url} failed to load`, error);
        }
      }),
    );
  }

  async resume(): Promise<void> {
    try {
      if (this.ctx.state !== "running") await this.ctx.resume();
    } catch {
      /* stays locked */
    }
  }

  onStateChange(cb: (state: string) => void): void {
    try {
      this.ctx.addEventListener("statechange", () => cb(this.ctx.state));
    } catch {
      /* no context */
    }
  }

  play(id: string, opts: { volume?: number; rate?: number } = {}): void {
    const buffer = this.buffers.get(id);
    if (!buffer || !this.ready) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    if (opts.rate) src.playbackRate.value = opts.rate;
    const g = ctx.createGain();
    g.gain.value = (opts.volume ?? this.specs.get(id)?.volume ?? 1) * this.levels.sfx;
    src.connect(g).connect(this.master);
    src.start();
  }

  private destFor(id: string): AudioNode {
    const bus: Bus = this.specs.get(id)?.bus ?? "sfx";
    if (bus === "music") return this.musicIn;
    if (bus === "ambience") return this.ambIn;
    return this.master;
  }

  loop(id: string, gain: number): LoopHandle | null {
    const buffer = this.buffers.get(id);
    if (!buffer) return null;
    return new WebLoop(this.ctx, buffer, this.destFor(id), gain, this.ctx.currentTime + 0.02);
  }

  startLocked(ids: readonly string[], gains: readonly number[]): LoopHandle[] {
    const at = this.ctx.currentTime + 0.05;
    const handles: LoopHandle[] = [];
    ids.forEach((id, i) => {
      const buffer = this.buffers.get(id);
      if (buffer) handles.push(new WebLoop(this.ctx, buffer, this.destFor(id), gains[i] ?? 1, at));
    });
    return handles;
  }

  setMusicDuck(gain: number, lowpassHz: number): void {
    if (!this.ready) return;
    const now = this.ctx.currentTime;
    this.musicDuck.gain.setTargetAtTime(gain * this.levels.music, now, 0.03);
    this.musicFilter.frequency.setTargetAtTime(lowpassHz, now, 0.03);
  }

  setAmbienceDuck(gain: number): void {
    if (!this.ready) return;
    this.ambDuck.gain.setTargetAtTime(gain * this.levels.ambience, this.ctx.currentTime, 0.03);
  }

  setMuted(m: boolean): void {
    this.muted = m;
    if (this.ready) this.master.gain.setTargetAtTime(m ? 0 : 1, this.ctx.currentTime, 0.02);
  }

  get isMuted(): boolean {
    return this.muted;
  }
}
