import type { RoundPhase } from "../../game/round-flow.ts";
import type { FitnessGameModule, GameModuleContext } from "../../hub/registry.ts";
import type { CalibrationBaseline } from "../../tracking/calibration.ts";
import { loadFonts } from "../bouncy-hurdles/renderer.ts";
import { loadHubArt } from "../../hub/hub-art.ts";
import { ResultsCard } from "../../ui/results-card.ts";
import type { RoundRecordResult } from "../../progression/leaderboard.ts";
import { KickRoundRecorder } from "./round-recorder.ts";
import { buildKickResults } from "./results-data.ts";
import type { Texture } from "pixi.js";
import { KickInput, type KickInputState } from "../../motion/kick-input.ts";
import { CoconutKickAudio } from "./audio.ts";
import { CoconutKickHud } from "./hud.ts";
import { CoconutKickRenderer, loadCoconutKickTextures } from "./renderer.ts";
import { CoconutKickSim, type CoconutKickEvent, type CoconutKickSummary } from "./sim.ts";
import type { Difficulty } from "./tunables.ts";

export const KICK_DIFFICULTY_KEY = "fitness-hub.coconut-kick.difficulty";

function isDifficulty(v: unknown): v is Difficulty {
  return v === "toddler_easy" || v === "family_standard";
}

function storedDifficulty(): Difficulty {
  try {
    const v = localStorage.getItem(KICK_DIFFICULTY_KEY);
    if (isDifficulty(v)) return v;
  } catch {
    // ignore
  }
  return "toddler_easy";
}

const FALLBACK_BASELINE: CalibrationBaseline = { noseY: 330, shoulderY: 410, hipY: 610, torsoHeight: 200, centerX: 960, ankleY: 960, calibratedAtMs: 0 };

/** Coconut Kick playable module (KB-2). */
export class CoconutKickModule implements FitnessGameModule {
  readonly id = "kickball" as const;
  readonly title = "Coconut Kick";
  readonly status = "ready" as const;

  private ctx: GameModuleContext | null = null;
  private renderer: CoconutKickRenderer | null = null;
  private hud: CoconutKickHud | null = null;
  private audioKit: CoconutKickAudio | null = null;
  private input: KickInput | null = null;
  private sim: CoconutKickSim | null = null;
  private summary: CoconutKickSummary | null = null;
  private difficulty: Difficulty = "toddler_easy";
  private lastPhase: RoundPhase | null = null;
  private ended = false;
  private roundIndex = 0;
  private raf = 0;
  private lastMs = 0;
  private timeMs = 0;
  private disposed = false;
  private generation = 0;
  private lastKick: KickInputState | null = null;
  private recentEvents: string[] = [];

  // ---- KB-3: persistence + shared results card ----
  private hubTex: Record<string, Texture> = {};
  private recorder: KickRoundRecorder | null = null;
  private lastRecord: RoundRecordResult | null = null;
  private resultsCard: ResultsCard | null = null;

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (this.input?.keyDown(e.key, e.repeat)) {
      if (e.key.startsWith("Arrow") || e.key === " ") e.preventDefault();
    }
  };
  private readonly onKeyUp = (e: KeyboardEvent): void => {
    this.input?.keyUp(e.key);
  };

  async mount(ctx: GameModuleContext): Promise<void> {
    this.ctx = ctx;
    this.disposed = false;
    const gen = ++this.generation;
    this.difficulty = isDifficulty(ctx.difficulty) ? ctx.difficulty : storedDifficulty();
    const [tex, hubTex] = await Promise.all([loadCoconutKickTextures(), loadHubArt(), loadFonts()]);
    this.hubTex = hubTex;
    if (this.disposed || gen !== this.generation) return;

    this.renderer = new CoconutKickRenderer(tex);
    ctx.layers.ar.addChild(this.renderer.view);
    this.hud = new CoconutKickHud(tex, {
      back: () => ctx.exit(),
      playAgain: () => {
        ctx.flow?.()?.replay(performance.now());
      },
      backToHub: () => ctx.exit(),
      setDifficulty: (d) => this.setDifficulty(d),
    });
    ctx.layers.chrome.addChild(this.hud.view);
    this.input = new KickInput({ preferKeyboard: ctx.input === "keyboard", difficulty: this.difficulty });
    this.recorder = ctx.progression ? new KickRoundRecorder({ store: ctx.progression }) : null;
    this.lastRecord = null;

    if (ctx.audio) {
      this.audioKit = new CoconutKickAudio(ctx.audio);
      void this.audioKit.load().then(() => {
        if (!this.disposed) this.audioKit?.startMusic();
      });
    }
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    this.lastMs = performance.now();
    const loop = (now: number): void => {
      if (this.disposed || gen !== this.generation) return;
      const dt = Math.min(100, Math.max(0, now - this.lastMs));
      this.lastMs = now;
      this.timeMs += dt;
      this.tick(dt, now);
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  private setupPhase(): boolean {
    const p = this.ctx?.flow?.()?.current ?? null;
    return p === "calibrate" || p === "countdown";
  }

  private setDifficulty(d: Difficulty): void {
    if (!this.setupPhase()) return;
    this.difficulty = d;
    this.ctx?.setDifficulty?.(d);
    this.input?.setDifficulty(d);
    try {
      localStorage.setItem(KICK_DIFFICULTY_KEY, d);
    } catch {
      // ignore
    }
  }

  private newRound(): void {
    this.roundIndex++;
    const seed = (Date.now() ^ (this.roundIndex * 2654435761)) >>> 0;
    this.sim = new CoconutKickSim({ difficulty: this.difficulty, seed });
    this.summary = null;
    this.ended = false;
    this.recentEvents = [];
    this.lastRecord = null;
    this.recorder?.reset();
    this.hideResults();
    this.renderer?.clearRound();
    this.input?.reset();
  }

  private tick(dtMs: number, now: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.renderer || !this.hud || !this.input) return;
    const flow = ctx.flow?.() ?? null;
    const phase: RoundPhase = flow ? flow.current : "play";

    if (phase !== this.lastPhase) {
      const prev = this.lastPhase;
      this.lastPhase = phase;
      if (phase === "play" && prev !== "paused") this.newRound();
      if (phase === "countdown" || phase === "calibrate") {
        this.sim = null;
        this.renderer.clearRound();
      }
      if (phase === "round-over" && this.sim && !this.summary) this.summary = this.sim.summary();
      if (phase === "round-over") this.finishRound();
      else this.hideResults();
    }

    const baseline = flow?.calibrationBaseline ?? FALLBACK_BASELINE;
    const kick = this.input.update(ctx.pose?.() ?? null, baseline, now);
    this.lastKick = kick;

    if (phase === "play" && this.sim) {
      const events = this.sim.step(dtMs / 1000, { kick });
      for (const e of events) this.onEvent(e);
      if (this.sim.isOver && !this.ended) {
        this.ended = true;
        this.summary = this.sim.summary();
        flow?.endRound(now);
      }
    }

    const sim = this.sim;
    const playing = !!sim && (phase === "play" || phase === "paused" || phase === "round-over");
    this.renderer.update(dtMs, {
      balls: sim ? sim.ballsState() : [],
      targets: sim ? sim.targetsState() : [],
      difficulty: this.difficulty,
      playing,
      timeMs: this.timeMs,
    });
    this.hud.update(dtMs, { phase, state: sim ? sim.state() : null, difficulty: this.difficulty, summary: this.summary });
    this.publish(phase);
  }

  // ---- KB-3 ----
  private finishRound(): void {
    const finished = !!this.sim && this.sim.isOver;
    if (finished && this.sim && !this.summary) this.summary = this.sim.summary();
    if (this.recorder) {
      const r = this.recorder.observe("round-over", this.summary, finished, this.difficulty);
      if (r) {
        this.lastRecord = r;
        if (r.rankedUp) this.ctx?.audio?.cue("sfx_rank_up");
      }
    }
    this.showResults();
  }

  private showResults(): void {
    const ctx = this.ctx;
    if (!ctx || this.resultsCard) return;
    const data = buildKickResults(this.summary, this.lastRecord ?? this.recorder?.lastResult ?? null, ctx.progression ?? null);
    this.resultsCard = new ResultsCard(this.hubTex, data, {
      playAgain: () => {
        ctx.flow?.()?.replay(performance.now());
      },
      secondary: () => {
        window.location.hash = "#/leaderboard";
      },
      secondaryLabel: "FAMILY LEAGUE",
      tertiary: () => ctx.exit(),
      tertiaryLabel: "BACK TO HUB",
    });
    ctx.layers.chrome.addChild(this.resultsCard.view);
  }

  private hideResults(): void {
    this.resultsCard?.destroy();
    this.resultsCard = null;
  }

  private onEvent(e: CoconutKickEvent): void {
    this.renderer?.handle(e);
    this.audioKit?.handle(e);
    this.recentEvents.push(e.type);
    if (this.recentEvents.length > 30) this.recentEvents.shift();
  }

  private publish(phase: RoundPhase | null): void {
    const sim = this.sim;
    (window as unknown as { __coconutKick?: unknown }).__coconutKick = {
      phase,
      difficulty: this.difficulty,
      state: sim ? sim.state() : null,
      balls: sim ? sim.ballsState() : [],
      targets: sim ? sim.targetsState() : [],
      summary: this.summary,
      recorded: this.lastRecord ? { playerId: this.lastRecord.playerId, total: this.lastRecord.totalFitPoints, rankedUp: this.lastRecord.rankedUp, newBest: this.lastRecord.isNewPersonalBest } : null,
      resultsCard: !!this.resultsCard,
      lastKick: this.lastKick,
      events: [...this.recentEvents],
    };
  }

  unmount(): void {
    this.disposed = true;
    this.generation++;
    cancelAnimationFrame(this.raf);
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    this.audioKit?.stopMusic();
    this.renderer?.destroy();
    this.hud?.destroy();
    this.hideResults();
    this.renderer = null;
    this.hud = null;
    this.ctx = null;
    delete (window as unknown as { __coconutKick?: unknown }).__coconutKick;
  }
}
