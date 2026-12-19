export function dbToGain(db: number): number {
  return Math.pow(10, db / 20);
}

const OPEN_HZ = 20000;

interface Hold {
  musicDb: number;
  ambienceDb: number;
  lowpassHz: number;
}

interface Timed {
  db: number;
  untilMs: number;
  releaseMs: number;
}

/**
 * Generic music/ambience ducking. Holds (pause, round over, ...) stay until
 * released; timed ducks (fanfare, big hit) last a duration then release.
 * The strongest active duck wins; values glide toward their targets.
 * Game-specific duck amounts belong in FS-4, not here.
 */
export class DuckMixer {
  musicGain = 1;
  ambienceGain = 1;
  lowpassHz = OPEN_HZ;
  private holds = new Map<string, Hold>();
  private timed: Timed[] = [];
  private clockMs = 0;

  /** Starts (or replaces) a named hold. */
  hold(name: string, musicDb: number, opts: { ambienceDb?: number; lowpassHz?: number } = {}): void {
    this.holds.set(name, { musicDb, ambienceDb: opts.ambienceDb ?? 0, lowpassHz: opts.lowpassHz ?? OPEN_HZ });
  }

  releaseHold(name: string): void {
    this.holds.delete(name);
  }

  hasHold(name: string): boolean {
    return this.holds.has(name);
  }

  /** Ducks music by db for durationMs, then glides back over releaseMs. */
  trigger(db: number, durationMs: number, releaseMs = 400): void {
    this.timed.push({ db, untilMs: this.clockMs + durationMs, releaseMs });
  }

  update(dtMs: number): void {
    this.clockMs += dtMs;
    let musicDb = 0;
    let ambDb = 0;
    let lp = OPEN_HZ;
    for (const h of this.holds.values()) {
      musicDb = Math.min(musicDb, h.musicDb);
      ambDb = Math.min(ambDb, h.ambienceDb);
      lp = Math.min(lp, h.lowpassHz);
    }
    for (const t of this.timed) {
      if (this.clockMs <= t.untilMs) musicDb = Math.min(musicDb, t.db);
      else if (this.clockMs <= t.untilMs + t.releaseMs) {
        const k = (this.clockMs - t.untilMs) / t.releaseMs;
        musicDb = Math.min(musicDb, t.db * (1 - k));
      }
    }
    this.timed = this.timed.filter((t) => this.clockMs <= t.untilMs + t.releaseMs);

    const tau = this.holds.size > 0 ? 45 : 90;
    const a = 1 - Math.exp(-dtMs / tau);
    this.musicGain += (dbToGain(musicDb) - this.musicGain) * a;
    this.ambienceGain += (dbToGain(ambDb) - this.ambienceGain) * a;
    const l = Math.log(this.lowpassHz) + (Math.log(lp) - Math.log(this.lowpassHz)) * a;
    this.lowpassHz = Math.exp(l);
  }
}
