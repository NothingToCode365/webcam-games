import type { RoundPhase } from "../../game/round-flow.ts";
import type { FitnessGameModule, GameModuleContext } from "../../hub/registry.ts";
import type { CalibrationBaseline } from "../../tracking/calibration.ts";
import { DodgeInput } from "../../tracking/dodge.ts";
import { TODDLER_CROUCH } from "../../tracking/crouch.ts";
import { TODDLER_LANE_MARGIN } from "../../tracking/lanes.ts";
import { JungleDodgeAudio } from "./audio.ts";
import { JungleDodgeHud } from "./hud.ts";
import { JungleDodgeRenderer, displayText, loadFonts, loadJungleDodgeTextures } from "./renderer.ts";
import { Container } from "pixi.js";
import { JungleDodgeSim, type JungleDodgeSummary } from "./sim.ts";
import { DEFAULT_DIFFICULTY, isDifficulty, type Difficulty } from "./tunables.ts";
import { RoundRecorder } from "./round-recorder.ts";
import { ResultsCard } from "../../ui/results-card.ts";
import { loadHubArt } from "../../hub/hub-art.ts";
import { buildResultsData } from "./results-data.ts";
import type { RoundRecordResult } from "../../progression/leaderboard.ts";
import type { Texture } from "pixi.js";

export const DIFFICULTY_STORAGE_KEY = "fitness-hub.jungle-dodge.difficulty";

function storedDifficulty(): Difficulty {
  try {
    const v = localStorage.getItem(DIFFICULTY_STORAGE_KEY);
    if (isDifficulty(v)) return v;
  } catch {
    // storage unavailable
  }
  return DEFAULT_DIFFICULTY;
}

/** Synthetic baseline for keyboard / fixture play before standing calibration exists. */
const FALLBACK_BASELINE: CalibrationBaseline = { noseY: 330, shoulderY: 410, hipY: 610, torsoHeight: 200, centerX: 960, ankleY: 960, calibratedAtMs: 0 };

/**
 * Jungle Dodge (Obstacle Course) playable module.
 * Drives JungleDodgeSim from F-4 DodgeInput (pose or keyboard), renders into layers.ar,
 * HUD into layers.chrome, and follows the shell's RoundFlow phases.
 */
export class JungleDodgeModule implements FitnessGameModule {
  readonly id = "obstacle-course" as const;
  readonly title = "Jungle Dodge";
  readonly status = "ready" as const;

  private ctx: GameModuleContext | null = null;
  private renderer: JungleDodgeRenderer | null = null;
  private hud: JungleDodgeHud | null = null;
  private audioKit: JungleDodgeAudio | null = null;
  private dodge: DodgeInput | null = null;
  private sim: JungleDodgeSim | null = null;
  private difficulty: Difficulty = DEFAULT_DIFFICULTY;
  private lastPhase: RoundPhase | null = null;
  private roundIndex = 0;
  private summary: JungleDodgeSummary | null = null;
  private ended = false;
  private raf = 0;
  private lastMs = 0;
  private disposed = false;
  private generation = 0;
  private hubTex: Record<string, Texture> = {};
  private recorder: RoundRecorder | null = null;
  private resultsCard: ResultsCard | null = null;
  private lastRecord: RoundRecordResult | null = null;
  private celebration: Container | null = null;
  private readonly pending: import("./sim.ts").JungleDodgeEvent[] = [];

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (this.dodge?.keyDown(e.key, e.repeat, performance.now())) {
      if (e.key.startsWith("Arrow")) e.preventDefault();
    }
  };
  private readonly onKeyUp = (e: KeyboardEvent): void => {
    this.dodge?.keyUp(e.key);
  };

  async mount(ctx: GameModuleContext): Promise<void> {
    this.ctx = ctx;
    this.disposed = false;
    const gen = ++this.generation;
    this.difficulty = isDifficulty(ctx.difficulty) ? ctx.difficulty : storedDifficulty();
    const [tex, hubTex] = await Promise.all([loadJungleDodgeTextures(), loadHubArt(), loadFonts()]);
    this.hubTex = hubTex;
    if (this.disposed || gen !== this.generation) return;

    const toddler = this.difficulty === "toddler_easy";
    this.dodge = new DodgeInput({
      preferKeyboard: ctx.input === "keyboard",
      laneCount: 3,
      config: toddler ? { lanes: { boundaryMarginFraction: TODDLER_LANE_MARGIN }, crouch: { ...TODDLER_CROUCH } } : {},
    });

    this.renderer = new JungleDodgeRenderer(tex);
    ctx.layers.ar.addChild(this.renderer.view);
    this.hud = new JungleDodgeHud(tex, {
      back: () => ctx.exit(),
      playAgain: () => { ctx.flow?.()?.replay(performance.now()); },
      setDifficulty: (d) => this.setDifficulty(d),
      streakFlare: () => undefined,
    });
    ctx.layers.chrome.addChild(this.hud.view);

    if (ctx.progression) this.recorder = new RoundRecorder({ store: ctx.progression });

    if (ctx.audio) {
      this.audioKit = new JungleDodgeAudio(ctx.audio);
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
      this.tick(dt, now);
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
    this.publish();
  }

  private setDifficulty(d: Difficulty): void {
    this.difficulty = d;
    this.ctx?.setDifficulty?.(d);
    try {
      localStorage.setItem(DIFFICULTY_STORAGE_KEY, d);
    } catch {
      // ignore
    }
    this.ctx?.audio?.cue("ui_confirm");
  }

  private newRound(): void {
    this.roundIndex++;
    const seed = (Date.now() ^ (this.roundIndex * 2654435761)) >>> 0;
    this.sim = new JungleDodgeSim({ difficulty: this.difficulty, seed });
    this.sim.on((e) => this.pending.push(e));
    this.ended = false;
    this.summary = null;
    this.lastRecord = null;
    this.recorder?.reset();
    this.renderer?.clearRound();
    this.dodge?.reset();
  }

  private tick(dt: number, now: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.renderer || !this.hud || !this.dodge) return;
    const flow = ctx.flow?.() ?? null;
    const phase: RoundPhase = flow ? flow.current : "play";

    if (phase !== this.lastPhase) {
      const prev = this.lastPhase;
      this.lastPhase = phase;
      if (phase === "play" && prev !== "paused") this.newRound();
      if (phase === "round-over") this.finishRound();
      else this.hideResults();
      if (phase === "countdown" || phase === "calibrate") {
        this.sim = null;
        this.renderer.clearRound();
      }
      if (phase === "round-over" && this.sim && !this.summary) this.summary = this.sim.summary();
      if (phase === "round-over" && !this.sim) this.summary = this.summary ?? null;
    }

    const baseline = flow?.calibrationBaseline ?? FALLBACK_BASELINE;
    const state = this.dodge.update(ctx.pose?.() ?? null, baseline, now);

    if (phase === "play" && this.sim) {
      this.sim.step(dt, state);
      if (this.sim.state().over && !this.ended) {
        this.ended = true;
        this.summary = this.sim.summary();
        flow?.endRound(now);
      }
    }

    const events = this.pending.splice(0);
    for (const e of events) {
      this.renderer.handle(e, state);
      this.audioKit?.handle(e);
      if (e.type === "streak_milestone") this.hud.flare();
    }

    const st = this.sim?.state();
    const showPlayer = phase === "play" || phase === "paused" || phase === "countdown";
    this.renderer.update(dt, st?.obstacles ?? [], state, showPlayer);
    this.hud.update(dt, {
      phase,
      remainingMs: st?.remainingMs ?? 60_000,
      cleared: st?.clearedCount ?? this.summary?.clearedCount ?? 0,
      score: st?.score ?? this.summary?.score ?? 0,
      streak: st?.streak ?? 0,
      difficulty: this.difficulty,
      summary: this.summary,
    });
    this.publish(state.lane, state.crouching, phase);
  }

  private finishRound(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const finished = !!this.sim && this.sim.state().over;
    if (finished && !this.summary && this.sim) this.summary = this.sim.summary();
    if (this.recorder && this.summary) {
      const r = this.recorder.observe("round-over", this.summary, this.difficulty, finished);
      if (r) {
        this.lastRecord = r;
        if (r.rankedUp) {
          ctx.audio?.cue("sfx_rank_up");
          this.showRankUp(r.newRank);
        }
      } else if (this.recorder.lastResult) {
        this.lastRecord = this.recorder.lastResult;
      }
    }
    this.showResults();
  }

  private showResults(): void {
    const ctx = this.ctx;
    if (!ctx || this.resultsCard) return;
    const data = buildResultsData(this.summary, this.lastRecord, ctx.progression ?? null);
    this.resultsCard = new ResultsCard(this.hubTex, data, {
      playAgain: () => { ctx.flow?.()?.replay(performance.now()); },
      secondary: () => { window.location.hash = "#/leaderboard"; },
      secondaryLabel: "FAMILY LEAGUE",
      tertiary: () => ctx.exit(),
      tertiaryLabel: "BACK TO HUB",
    });
    ctx.layers.chrome.addChild(this.resultsCard.view);
  }

  private hideResults(): void {
    this.resultsCard?.destroy();
    this.resultsCard = null;
    if (this.celebration) {
      this.celebration.destroy({ children: true });
      this.celebration = null;
    }
  }

  private showRankUp(rank: string): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const c = new Container();
    const t = displayText("RANK UP!  " + rank.replace(/_/g, " ").toUpperCase(), 64, 0xffd64a);
    t.anchor.set(0.5);
    c.addChild(t);
    c.position.set(960, 120);
    ctx.layers.chrome.addChild(c);
    this.celebration = c;
  }

  private publish(lane?: number, crouching?: boolean, phase?: string | null): void {
    const st = this.sim?.state();
    (window as unknown as { __jungleDodge?: unknown }).__jungleDodge = {
      difficulty: this.difficulty,
      phase: phase ?? this.lastPhase,
      lane,
      crouching,
      elapsedMs: st?.elapsedMs ?? 0,
      obstacles: st?.obstacles.map((o) => ({ id: o.id, kind: o.kind, y: Math.round(o.baselineY), result: o.result })) ?? [],
      cleared: st?.clearedCount ?? 0,
      hits: st?.hitCount ?? 0,
      score: st?.score ?? 0,
      streak: st?.streak ?? 0,
      summary: this.summary,
      recorded: this.recorder?.hasRecorded ?? false,
      record: this.lastRecord,
      plan: this.sim?.plan.length ?? 0,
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
    delete (window as unknown as { __jungleDodge?: unknown }).__jungleDodge;
  }
}

