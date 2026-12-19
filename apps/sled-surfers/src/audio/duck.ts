export function dbToGain(db: number): number {
  return Math.pow(10, db / 20);
}

const OPEN_HZ = 20000;

interface Timed {
  db: number;
  untilMs: number;
  releaseMs: number;
}

/**
 * Music/ambience bus ducking from the manifest's ducking_rules.
 * Pause: music -6 dB, low-pass 900 Hz, ambience out.
 * Slow-motion: music and ambience -3 dB, low-pass 2 kHz.
 * New best: music -6 dB for the fanfare, release 600 ms.
 * Big bonk: music -3 dB for 300 ms, release 350 ms.
 * The strongest active duck wins; values glide toward their targets.
 */
export class DuckMixer {
  musicGain = 1;
  ambienceGain = 1;
  lowpassHz = OPEN_HZ;
  private paused = false;
  private slowmo = false;
  private timed: Timed[] = [];
  private clockMs = 0;
  private gameOver = false;

  /** Run over: music -12 dB until the next run starts. */
  setGameOver(g: boolean): void {
    this.gameOver = g;
  }

  setPaused(p: boolean): void {
    this.paused = p;
  }

  setSlowmo(s: boolean): void {
    this.slowmo = s;
  }

  trigger(kind: "newBest" | "bigBonk", durationMs: number): void {
    if (kind === "newBest") this.timed.push({ db: -6, untilMs: this.clockMs + durationMs, releaseMs: 600 });
    else this.timed.push({ db: -3, untilMs: this.clockMs + 300, releaseMs: 350 });
  }

  update(dtMs: number): void {
    this.clockMs += dtMs;
    let musicDb = 0;
    let ambDb = 0;
    let lp = OPEN_HZ;
    let tau = 40;
    if (this.paused) {
      musicDb = Math.min(musicDb, -6);
      lp = Math.min(lp, 900);
      tau = 45;
    }
    if (this.slowmo) {
      musicDb = Math.min(musicDb, -3);
      ambDb = Math.min(ambDb, -3);
      lp = Math.min(lp, 2000);
    }
    if (this.gameOver) {
      musicDb = Math.min(musicDb, -12);
      tau = 400;
    }
    for (const t of this.timed) {
      if (this.clockMs <= t.untilMs) musicDb = Math.min(musicDb, t.db);
      else if (this.clockMs <= t.untilMs + t.releaseMs) {
        const k = (this.clockMs - t.untilMs) / t.releaseMs;
        musicDb = Math.min(musicDb, t.db * (1 - k));
      }
    }
    this.timed = this.timed.filter((t) => this.clockMs <= t.untilMs + t.releaseMs);

    // releasing back up uses the longer release times
    const targetMusic = dbToGain(musicDb);
    if (targetMusic > this.musicGain) tau = this.paused || this.slowmo ? tau : 90;
    const a = 1 - Math.exp(-dtMs / Math.max(1, tau));
    this.musicGain += (dbToGain(musicDb) - this.musicGain) * a;
    const ambTarget = this.paused ? 0 : dbToGain(ambDb);
    this.ambienceGain += (ambTarget - this.ambienceGain) * a;
    // glide low-pass in log space
    const l = Math.log(this.lowpassHz) + (Math.log(lp) - Math.log(this.lowpassHz)) * a;
    this.lowpassHz = Math.exp(l);
  }
}
