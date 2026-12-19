import type { RoundPhase } from "../../game/round-flow.ts";
import type { FitnessGameModule, GameModuleContext } from "../../hub/registry.ts";
import type { CalibrationBaseline } from "../../tracking/calibration.ts";
import { HurdleInput } from "../../motion/hurdle-input.ts";
import { BouncyHurdlesAudio } from "./audio.ts";
import { BouncyHurdlesHud } from "./hud.ts";
import { BouncyHurdlesRenderer, loadBouncyHurdlesTextures, loadFonts } from "./renderer.ts";
import { BouncyHurdlesSim, type BouncyHurdlesEvent, type BouncyHurdlesSummary } from "./sim.ts";
import type { Difficulty } from "./tunables.ts";
import { BouncyHurdles2PSim, type BouncyHurdles2PSummary, type PlayerTag } from "./sim2p.ts";
import { BouncyHurdles2PRenderer, loadBouncyHurdles2PTextures } from "./renderer2p.ts";
import { BouncyHurdles2PHud, type PlayerMode } from "./hud2p.ts";
import { DualStandingCalibrator, type DualCalibrationState } from "../../pose/dual-calibrator.ts";
import { JumpDetector } from "../../motion/jump.ts";
import { RunCadenceDetector } from "../../motion/run-cadence.ts";
import type { HurdleInputState } from "../../motion/hurdle-input.ts";
import type { StagePose } from "../../tracking/types.ts";
import { Container } from "pixi.js";
import type { Texture } from "pixi.js";
import { loadHubArt } from "../../hub/hub-art.ts";
import { ResultsCard } from "../../ui/results-card.ts";
import { HurdlesRoundRecorder, type HurdlesRecordOutcome } from "./round-recorder.ts";
import { buildHurdles1PResults, buildHurdles2PCompare, buildHurdles2PResults } from "./results-data.ts";
import { ESPRESSO, displayText } from "./renderer.ts";
import { Graphics } from "pixi.js";

const MODE_STORAGE_KEY = "fitness-hub.bouncy-hurdles.players";

function initialMode(): PlayerMode {
  try {
    const q = new URLSearchParams(window.location.search).get("players");
    if (q === "2") return "2p";
    if (q === "1") return "1p";
    if (localStorage.getItem(MODE_STORAGE_KEY) === "2p") return "2p";
  } catch {
    // ignore
  }
  return "1p";
}

/** Per-player pose input for 2P: own JumpDetector and RunCadenceDetector. */
class PosePlayerInput {
  readonly jump: JumpDetector;
  readonly cadence: RunCadenceDetector;
  constructor(d: Difficulty) {
    this.jump = new JumpDetector(d);
    this.cadence = new RunCadenceDetector(d);
  }
  setDifficulty(d: Difficulty): void {
    this.jump.setDifficulty(d);
    this.cadence.setDifficulty(d);
  }
  update(pose: StagePose | null, baseline: CalibrationBaseline | null, tMs: number): HurdleInputState {
    const j = this.jump.update(pose, baseline, tMs);
    const c = this.cadence.update(pose, baseline, tMs);
    return { speed01: c.speed01, cadenceHz: c.cadenceHz, justJumped: j.justJumped, airborne: j.airborne, tracked: j.tracked || c.tracked, source: "pose" };
  }
  reset(): void {
    this.jump.reset();
    this.cadence.reset();
  }
}

export const DIFFICULTY_STORAGE_KEY = "fitness-hub.bouncy-hurdles.difficulty";

function isDifficulty(v: unknown): v is Difficulty {
  return v === "toddler_easy" || v === "family_standard";
}

function storedDifficulty(): Difficulty {
  try {
    const v = localStorage.getItem(DIFFICULTY_STORAGE_KEY);
    if (isDifficulty(v)) return v;
  } catch {
    // storage unavailable
  }
  return "toddler_easy";
}

const FALLBACK_BASELINE: CalibrationBaseline = { noseY: 330, shoulderY: 410, hipY: 610, torsoHeight: 200, centerX: 960, ankleY: 960, calibratedAtMs: 0 };

/** Bouncy Hurdles 1P playable module (HR-2). */
export class BouncyHurdlesModule implements FitnessGameModule {
  readonly id = "hurdle-race" as const;
  readonly title = "Bouncy Hurdles";
  readonly status = "ready" as const;

  private ctx: GameModuleContext | null = null;
  private renderer: BouncyHurdlesRenderer | null = null;
  private hud: BouncyHurdlesHud | null = null;
  private audioKit: BouncyHurdlesAudio | null = null;
  private input: HurdleInput | null = null;
  private sim: BouncyHurdlesSim | null = null;
  private difficulty: Difficulty = "toddler_easy";
  private lastPhase: RoundPhase | null = null;
  private roundIndex = 0;
  private summary: BouncyHurdlesSummary | null = null;
  private ended = false;
  private raf = 0;
  private lastMs = 0;
  private disposed = false;
  private generation = 0;

  // ---- 2P (HR-3) ----
  private mode: PlayerMode = "1p";
  private renderer2p: BouncyHurdles2PRenderer | null = null;
  private hud2p: BouncyHurdles2PHud | null = null;
  private sim2p: BouncyHurdles2PSim | null = null;
  private summary2p: BouncyHurdles2PSummary | null = null;
  private dual = new DualStandingCalibrator();
  private dualState: DualCalibrationState | null = null;
  private poseInputs: Record<PlayerTag, PosePlayerInput> | null = null;
  private readonly kbJumpQueued: Record<PlayerTag, boolean> = { p1: false, p2: false };
  private baselines2p: Record<PlayerTag, CalibrationBaseline | null> = { p1: null, p2: null };
  private lastPhase2p: RoundPhase | null = null;

  // ---- HR-4: persistence + shared results card ----
  private hubTex: Record<string, Texture> = {};
  private recorder: HurdlesRoundRecorder | null = null;
  private lastRecord: HurdlesRecordOutcome | null = null;
  private resultsCard: ResultsCard | null = null;
  private compare2p: Container | null = null;

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (this.mode === "2p") {
      if (e.repeat) return;
      if (e.code === "KeyW" || e.code === "Space" || e.key === "w" || e.key === " ") {
        this.kbJumpQueued.p1 = true;
        e.preventDefault();
      } else if (e.code === "ArrowUp" || e.code === "ShiftRight" || e.key === "Enter") {
        this.kbJumpQueued.p2 = true;
        e.preventDefault();
      }
      return;
    }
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
    const [tex, tex2p, hubTex] = await Promise.all([loadBouncyHurdlesTextures(), loadBouncyHurdles2PTextures(), loadHubArt(), loadFonts()]);
    this.hubTex = hubTex;
    if (this.disposed || gen !== this.generation) return;
    this.mode = initialMode();

    this.input = new HurdleInput({ preferKeyboard: ctx.input === "keyboard", difficulty: this.difficulty });
    this.renderer = new BouncyHurdlesRenderer(tex);
    ctx.layers.ar.addChild(this.renderer.view);
    this.hud = new BouncyHurdlesHud(tex, {
      back: () => ctx.exit(),
      playAgain: () => {
        ctx.flow?.()?.replay(performance.now());
      },
      backToHub: () => ctx.exit(),
      setDifficulty: (d) => this.setDifficulty(d),
    });
    ctx.layers.chrome.addChild(this.hud.view);

    this.renderer2p = new BouncyHurdles2PRenderer({ ...tex, ...tex2p });
    ctx.layers.ar.addChild(this.renderer2p.view);
    this.hud2p = new BouncyHurdles2PHud({ ...tex, ...tex2p }, {
      setMode: (m) => this.setMode(m),
      back: () => ctx.exit(),
      playAgain: () => {
        ctx.flow?.()?.replay(performance.now());
      },
      backToHub: () => ctx.exit(),
    });
    ctx.layers.chrome.addChild(this.hud2p.view);
    this.poseInputs = { p1: new PosePlayerInput(this.difficulty), p2: new PosePlayerInput(this.difficulty) };
    this.recorder = ctx.progression ? new HurdlesRoundRecorder({ store: ctx.progression }) : null;
    this.lastRecord = null;
    this.applyModeVisibility();

    if (ctx.audio) {
      this.audioKit = new BouncyHurdlesAudio(ctx.audio);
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
    this.publish(null);
  }

  private setDifficulty(d: Difficulty): void {
    this.difficulty = d;
    this.ctx?.setDifficulty?.(d);
    this.input?.setDifficulty(d);
    try {
      localStorage.setItem(DIFFICULTY_STORAGE_KEY, d);
    } catch {
      // ignore
    }
  }

  private setMode(m: PlayerMode): void {
    const phase = this.ctx?.flow?.()?.current ?? null;
    if (phase !== "calibrate" && phase !== "countdown") return;
    this.mode = m;
    try {
      localStorage.setItem(MODE_STORAGE_KEY, m);
    } catch {
      // ignore
    }
    this.dual.reset();
    this.dualState = null;
    this.applyModeVisibility();
  }

  private applyModeVisibility(): void {
    const two = this.mode === "2p";
    if (this.renderer) this.renderer.view.visible = !two;
    if (this.hud) this.hud.view.visible = !two;
    if (this.renderer2p) this.renderer2p.view.visible = two;
    if (this.hud2p) this.hud2p.view.visible = true;
  }

  private newRace(): void {
    this.roundIndex++;
    const seed = (Date.now() ^ (this.roundIndex * 2654435761)) >>> 0;
    this.sim = new BouncyHurdlesSim({ difficulty: this.difficulty, seed });
    this.ended = false;
    this.summary = null;
    this.lastRecord = null;
    this.recorder?.reset();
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
      if (phase === "play" && prev !== "paused") this.newRace();
      if (phase === "countdown" || phase === "calibrate") {
        this.sim = null;
        this.renderer.clearRound();
      }
      if (phase === "round-over" && this.sim && !this.summary) this.summary = this.sim.summary();
      if (this.mode === "1p") {
        if (phase === "round-over") this.finishRound1p();
        else this.hideResults();
      }
    }

    const baseline = flow?.calibrationBaseline ?? FALLBACK_BASELINE;
    const input = this.input.update(ctx.pose?.() ?? null, baseline, now);

    let events: BouncyHurdlesEvent[] = [];
    if (phase === "play" && this.sim && this.mode === "1p") {
      events = this.sim.step(dtMs / 1000, input);
      if (this.sim.isOver && !this.ended) {
        this.ended = true;
        this.summary = this.sim.summary();
        flow?.endRound(now);
      }
    }
    for (const e of events) {
      this.renderer.handle(e);
      this.audioKit?.handle(e);
    }

    const sim = this.sim;
    const racing = !!sim && (phase === "play" || phase === "paused" || phase === "round-over");
    const hurdles = sim ? sim.hurdles() : [];
    const finishGap = sim ? sim.track.finishUnits - sim.runner.distanceUnits : 99;
    const st = sim?.state();
    this.renderer.update(dtMs, {
      hurdles,
      finishGapUnits: finishGap,
      jumpHeight01: st?.jumpHeight01 ?? 0,
      airborne: st?.airborne ?? false,
      racing,
      finished: this.ended,
    });
    const judged = sim ? sim.runner.outcomes.filter((o) => o !== "pending").length : 0;
    this.hud.update(dtMs, {
      phase,
      elapsedSec: st?.elapsedSec ?? 0,
      judged: this.summary ? this.summary.hurdlesCleared + this.summary.hurdlesStumbled : judged,
      total: 10,
      score: st?.score ?? this.summary?.score ?? 0,
      streak: st?.streak ?? 0,
      speed01: input.speed01,
      difficulty: this.difficulty,
      summary: this.summary,
    });
    if (this.mode === "2p") {
      this.tick2p(dtMs, now, phase);
      return;
    }
    this.hud2p?.update(dtMs, {
      phase,
      mode: this.mode,
      elapsedSec: 0,
      p1Judged: 0,
      p2Judged: 0,
      p1Progress01: 0,
      p2Progress01: 0,
      p1Ready: false,
      p2Ready: false,
      summary: null,
    });
    this.publish(phase, input.speed01, input.justJumped);
  }

  private kbInput(tag: PlayerTag): HurdleInputState {
    const j = this.kbJumpQueued[tag];
    this.kbJumpQueued[tag] = false;
    // Auto-run cruise for keyboard testing.
    return { speed01: 1, cadenceHz: 3, justJumped: j, airborne: false, tracked: true, source: "keyboard" };
  }

  private tick2p(dtMs: number, now: number, phase: RoundPhase): void {
    const ctx = this.ctx;
    if (!ctx || !this.renderer2p || !this.hud2p || !this.poseInputs) return;
    const flow = ctx.flow?.() ?? null;
    const keyboard = ctx.input === "keyboard";
    const poses = ctx.poses?.() ?? { p1: null, p2: null };

    if (phase === "calibrate" && !keyboard) {
      this.dualState = this.dual.update(poses, now);
      if (this.dualState.bothReady) {
        this.baselines2p = { p1: this.dualState.p1, p2: this.dualState.p2 };
        flow?.skipToCountdown(now);
      }
    }

    if (phase !== this.lastPhase2p) {
      const prev = this.lastPhase2p;
      this.lastPhase2p = phase;
      if (phase === "play" && prev !== "paused") this.newRace2p();
      if (phase === "countdown" || phase === "calibrate") {
        this.sim2p = null;
        this.renderer2p.clearRound();
      }
      if (phase === "round-over") this.finishRound2p();
      else this.hideResults();
    }

    const inputs: Record<PlayerTag, HurdleInputState> = { p1: this.kbInput("p1"), p2: this.kbInput("p2") };
    if (!keyboard) {
      for (const tag of ["p1", "p2"] as PlayerTag[]) {
        inputs[tag] = this.poseInputs[tag].update(poses[tag], this.baselines2p[tag] ?? FALLBACK_BASELINE, now);
      }
    }

    if (phase === "play" && this.sim2p) {
      const events = this.sim2p.step(dtMs / 1000, inputs);
      for (const e of events) {
        this.renderer2p.handle(e.player, e);
        this.audioKit?.handle(e);
      }
      if (this.sim2p.isOver && !this.ended) {
        this.ended = true;
        this.summary2p = this.sim2p.summary();
        flow?.endRound(now);
      }
    }
    if (phase === "round-over" && this.sim2p && !this.summary2p) this.summary2p = this.sim2p.summary();

    const sim = this.sim2p;
    const lane = (tag: PlayerTag) => {
      const r = sim?.runner(tag);
      return {
        hurdles: sim ? sim.hurdles(tag) : [],
        finishGapUnits: sim && r ? sim.track.finishUnits - r.distanceUnits : 99,
        jumpHeight01: r?.jumpHeight01 ?? 0,
        airborne: r?.airborne ?? false,
      };
    };
    this.renderer2p.update(dtMs, {
      p1: lane("p1"),
      p2: lane("p2"),
      racing: !!sim && (phase === "play" || phase === "paused" || phase === "round-over"),
    });
    const judged = (tag: PlayerTag) => (sim ? sim.runner(tag).outcomes.filter((o) => o !== "pending").length : 0);
    this.hud2p.update(dtMs, {
      phase,
      mode: this.mode,
      elapsedSec: sim?.elapsedSec ?? 0,
      p1Judged: judged("p1"),
      p2Judged: judged("p2"),
      p1Progress01: this.dualState?.p1Progress01 ?? 0,
      p2Progress01: this.dualState?.p2Progress01 ?? 0,
      p1Ready: !!this.dualState?.p1,
      p2Ready: !!this.dualState?.p2,
      summary: this.summary2p,
    });
    (window as unknown as { __bouncyHurdles2P?: unknown }).__bouncyHurdles2P = {
      mode: this.mode,
      phase,
      elapsedSec: sim?.elapsedSec ?? 0,
      over: sim?.isOver ?? false,
      summary: this.summary2p,
      dual: this.dualState ? { p1: this.dualState.p1Progress01, p2: this.dualState.p2Progress01, bothReady: this.dualState.bothReady } : null,
      p1: sim ? { distance: sim.p1.distanceUnits, cleared: sim.p1.cleared, stumbled: sim.p1.stumbled, finished: sim.p1.finished } : null,
      p2: sim ? { distance: sim.p2.distanceUnits, cleared: sim.p2.cleared, stumbled: sim.p2.stumbled, finished: sim.p2.finished } : null,
    };
  }

  private newRace2p(): void {
    this.roundIndex++;
    const seed = (Date.now() ^ (this.roundIndex * 2654435761)) >>> 0;
    this.sim2p = new BouncyHurdles2PSim({ difficulty: this.difficulty, seed });
    this.ended = false;
    this.summary2p = null;
    this.lastRecord = null;
    this.recorder?.reset();
    this.renderer2p?.clearRound();
    this.poseInputs?.p1.reset();
    this.poseInputs?.p2.reset();
  }

  // ---- HR-4 ----
  private finishRound1p(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const finished = !!this.sim && this.sim.isOver;
    if (finished && this.sim && !this.summary) this.summary = this.sim.summary();
    if (this.recorder) {
      const r = this.recorder.observe1P("round-over", this.summary, this.difficulty, finished);
      if (r) this.onRecorded(r);
    }
    this.showResults();
  }

  private finishRound2p(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const finished = !!this.sim2p && this.sim2p.isOver;
    if (finished && this.sim2p && !this.summary2p) this.summary2p = this.sim2p.summary();
    if (this.recorder) {
      const r = this.recorder.observe2P("round-over", this.summary2p, this.difficulty, finished);
      if (r) this.onRecorded(r);
    }
    this.showResults();
  }

  private onRecorded(r: HurdlesRecordOutcome): void {
    this.lastRecord = r;
    if (r.p1.rankedUp || r.p2?.rankedUp) {
      this.ctx?.audio?.cue("sfx_rank_up");
    }
  }

  private showResults(): void {
    const ctx = this.ctx;
    if (!ctx || this.resultsCard) return;
    const store = ctx.progression ?? null;
    const two = this.mode === "2p";
    const data = two
      ? buildHurdles2PResults(this.summary2p, this.lastRecord ?? this.recorder?.lastResult ?? null, store)
      : buildHurdles1PResults(this.summary, (this.lastRecord ?? this.recorder?.lastResult ?? null)?.p1 ?? null, store);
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
    if (two) this.showCompare2p();
  }

  /** Compact winner banner + P1 vs P2 strip across the top of the screen, above the shared card. */
  private showCompare2p(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const c = buildHurdles2PCompare(this.summary2p);
    const v = new Container();
    v.label = "bouncy-hurdles-2p-compare";
    v.addChild(new Graphics().roundRect(540, 14, 840, 118, 30).fill({ color: 0xfff6e3, alpha: 0.96 }).stroke({ width: 6, color: ESPRESSO }));
    const add = (text: string, x: number, y: number, size: number, color: number, bold = true) => {
      const t = displayText(text, size, color, bold);
      t.anchor.set(0.5);
      t.position.set(x, y);
      v.addChild(t);
    };
    add(c.banner, 960, 48, 44, 0xe0661a);
    add("P1", 640, 96, 32, 0xff6f61);
    add(c.p1.time + "   " + c.p1.cleared + "   " + c.p1.fitPoints, 810, 96, 28, ESPRESSO, false);
    add("P2", 1030, 96, 32, 0x4fb3f6);
    add(c.p2.time + "   " + c.p2.cleared + "   " + c.p2.fitPoints, 1200, 96, 28, ESPRESSO, false);
    ctx.layers.chrome.addChild(v);
    this.compare2p = v;
  }

  private hideResults(): void {
    this.resultsCard?.destroy();
    this.resultsCard = null;
    if (this.compare2p) {
      this.compare2p.destroy({ children: true });
      this.compare2p = null;
    }
  }



  private publish(phase: RoundPhase | null, speed01 = 0, jumped = false): void {
    const st = this.sim?.state();
    (window as unknown as { __bouncyHurdles?: unknown }).__bouncyHurdles = {
      difficulty: this.difficulty,
      phase,
      elapsedSec: st?.elapsedSec ?? 0,
      distanceMeters: st?.distanceMeters ?? 0,
      speedMps: st?.speedMps ?? 0,
      speed01,
      jumped,
      cleared: st?.cleared ?? 0,
      stumbled: st?.stumbled ?? 0,
      over: st?.over ?? false,
      summary: this.summary,
      hurdles: this.sim?.hurdles().map((h) => ({ n: h.number, kind: h.kind, y: Math.round(h.baselineY), outcome: h.outcome })) ?? [],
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
    this.renderer2p?.destroy();
    this.hud2p?.destroy();
    this.hideResults();
    this.renderer = null;
    this.hud = null;
    this.ctx = null;
    delete (window as unknown as { __bouncyHurdles?: unknown }).__bouncyHurdles;
  }
}
