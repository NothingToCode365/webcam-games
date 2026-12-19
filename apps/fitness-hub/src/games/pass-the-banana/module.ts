import type { RoundPhase } from "../../game/round-flow.ts";
import type { FitnessGameModule, GameModuleContext } from "../../hub/registry.ts";
import type { CalibrationBaseline } from "../../tracking/calibration.ts";
import type { HurdleInputState } from "../../motion/hurdle-input.ts";
import { RunCadenceDetector } from "../../motion/run-cadence.ts";
import { DualStandingCalibrator, type DualCalibrationState } from "../../pose/dual-calibrator.ts";
import type { StagePose } from "../../tracking/types.ts";
import { loadFonts } from "../bouncy-hurdles/renderer.ts";
import { loadHubArt } from "../../hub/hub-art.ts";
import { ResultsCard } from "../../ui/results-card.ts";
import { RelayRoundRecorder, type RelayRecordOutcome } from "./round-recorder.ts";
import { buildRelayResults } from "./results-data.ts";
import type { Texture } from "pixi.js";
import { PassTheBananaAudio } from "./audio.ts";
import { PassTheBananaHud } from "./hud.ts";
import { PassTheBananaRenderer, loadPassTheBananaTextures } from "./renderer.ts";
import { PassTheBananaSim, type PassTheBananaEvent, type PassTheBananaSummary, type RelayInput, type RelayPoses } from "./sim.ts";
import { cameraSlotFor, type CameraSlot } from "./slots.ts";
import type { Difficulty } from "./tunables.ts";

export const RELAY_DIFFICULTY_KEY = "fitness-hub.pass-the-banana.difficulty";
export const RELAY_PLAYERS_KEY = "fitness-hub.pass-the-banana.players";

function isDifficulty(v: unknown): v is Difficulty {
  return v === "toddler_easy" || v === "family_standard";
}

function storedDifficulty(): Difficulty {
  try {
    const v = localStorage.getItem(RELAY_DIFFICULTY_KEY);
    if (isDifficulty(v)) return v;
  } catch {
    // ignore
  }
  return "toddler_easy";
}

/** ?players=N overrides; otherwise stored choice; default 2P. */
export function initialPlayerCount(search: string, stored: string | null): number {
  const q = new URLSearchParams(search).get("players");
  const qn = q ? Number(q) : NaN;
  if ([1, 2, 3, 4].includes(qn)) return qn;
  const sn = stored ? Number(stored) : NaN;
  if ([1, 2, 3, 4].includes(sn)) return sn;
  return 2;
}

const FALLBACK_BASELINE: CalibrationBaseline = { noseY: 330, shoulderY: 410, hipY: 610, torsoHeight: 200, centerX: 960, ankleY: 960, calibratedAtMs: 0 };
const KB_RUN: HurdleInputState = { speed01: 1, cadenceHz: 3, justJumped: false, airborne: false, tracked: true, source: "keyboard" };

/** Pass the Banana playable module (RL-2). */
export class PassTheBananaModule implements FitnessGameModule {
  readonly id = "relay" as const;
  readonly title = "Pass the Banana";
  readonly status = "ready" as const;

  private ctx: GameModuleContext | null = null;
  private renderer: PassTheBananaRenderer | null = null;
  private hud: PassTheBananaHud | null = null;
  private audioKit: PassTheBananaAudio | null = null;
  private sim: PassTheBananaSim | null = null;
  private summary: PassTheBananaSummary | null = null;
  private difficulty: Difficulty = "toddler_easy";
  private playerCount = 2;
  private lastPhase: RoundPhase | null = null;
  private ended = false;
  private approaching = false;
  private raf = 0;
  private lastMs = 0;
  private disposed = false;
  private generation = 0;
  private cadence: Record<CameraSlot, RunCadenceDetector> | null = null;
  private dual = new DualStandingCalibrator();
  private dualState: DualCalibrationState | null = null;
  private baselines: Record<CameraSlot, CalibrationBaseline | null> = { p1: null, p2: null };
  private kbPassQueued = false;
  private legStartElapsed = 0;
  private splits: number[] = [];

  // ---- RL-3: persistence + shared results card ----
  private hubTex: Record<string, Texture> = {};
  private recorder: RelayRoundRecorder | null = null;
  private lastRecord: RelayRecordOutcome | null = null;
  private resultsCard: ResultsCard | null = null;

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (e.repeat) return;
    if (e.code === "Space" || e.code === "Enter" || e.key === " " || e.key === "Enter") {
      this.kbPassQueued = true;
      if (e.key === " ") e.preventDefault();
    }
  };

  async mount(ctx: GameModuleContext): Promise<void> {
    this.ctx = ctx;
    this.disposed = false;
    const gen = ++this.generation;
    this.difficulty = isDifficulty(ctx.difficulty) ? ctx.difficulty : storedDifficulty();
    let stored: string | null = null;
    try {
      stored = localStorage.getItem(RELAY_PLAYERS_KEY);
    } catch {
      // ignore
    }
    this.playerCount = initialPlayerCount(window.location.search, stored);
    const [tex, hubTex] = await Promise.all([loadPassTheBananaTextures(), loadHubArt(), loadFonts()]);
    this.hubTex = hubTex;
    if (this.disposed || gen !== this.generation) return;

    this.renderer = new PassTheBananaRenderer(tex);
    ctx.layers.ar.addChild(this.renderer.view);
    this.hud = new PassTheBananaHud(tex, {
      back: () => ctx.exit(),
      playAgain: () => {
        ctx.flow?.()?.replay(performance.now());
      },
      backToHub: () => ctx.exit(),
      setDifficulty: (d) => this.setDifficulty(d),
      setPlayerCount: (n) => this.setPlayerCount(n),
    });
    ctx.layers.chrome.addChild(this.hud.view);
    this.cadence = { p1: new RunCadenceDetector(this.difficulty), p2: new RunCadenceDetector(this.difficulty) };
    this.recorder = ctx.progression ? new RelayRoundRecorder({ store: ctx.progression }) : null;
    this.lastRecord = null;

    if (ctx.audio) {
      this.audioKit = new PassTheBananaAudio(ctx.audio);
      void this.audioKit.load().then(() => {
        if (!this.disposed) this.audioKit?.startMusic();
      });
    }
    window.addEventListener("keydown", this.onKeyDown);
    this.lastMs = performance.now();
    const loop = (now: number): void => {
      if (this.disposed || gen !== this.generation) return;
      const dt = Math.min(100, Math.max(0, now - this.lastMs));
      this.lastMs = now;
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
    this.cadence?.p1.setDifficulty?.(d);
    this.cadence?.p2.setDifficulty?.(d);
    try {
      localStorage.setItem(RELAY_DIFFICULTY_KEY, d);
    } catch {
      // ignore
    }
  }

  private setPlayerCount(n: number): void {
    if (!this.setupPhase()) return;
    this.playerCount = n;
    this.dual.reset();
    this.dualState = null;
    try {
      localStorage.setItem(RELAY_PLAYERS_KEY, String(n));
    } catch {
      // ignore
    }
  }

  private newRelay(): void {
    this.sim = new PassTheBananaSim({ difficulty: this.difficulty, playerCount: this.playerCount });
    this.summary = null;
    this.ended = false;
    this.approaching = false;
    this.splits = [];
    this.legStartElapsed = 0;
    this.lastRecord = null;
    this.recorder?.reset();
    this.hideResults();
    this.renderer?.clearRound();
    this.cadence?.p1.reset();
    this.cadence?.p2.reset();
  }

  private tick(dtMs: number, now: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.renderer || !this.hud || !this.cadence) return;
    const flow = ctx.flow?.() ?? null;
    const phase: RoundPhase = flow ? flow.current : "play";
    const keyboard = ctx.input === "keyboard";
    const poses = ctx.poses?.() ?? { p1: null, p2: null };

    // 2P+ pose calibration: both camera slots must be ready.
    if (phase === "calibrate" && !keyboard && this.playerCount >= 2) {
      this.dualState = this.dual.update(poses, now);
      if (this.dualState.bothReady) {
        this.baselines = { p1: this.dualState.p1, p2: this.dualState.p2 };
        flow?.skipToCountdown(now);
      }
    }

    if (phase !== this.lastPhase) {
      const prev = this.lastPhase;
      this.lastPhase = phase;
      if (phase === "play" && prev !== "paused") this.newRelay();
      if (phase === "countdown" || phase === "calibrate") {
        this.sim = null;
        this.renderer.clearRound();
      }
      if (phase === "round-over" && this.sim && !this.summary) this.summary = this.sim.summary();
      if (phase === "round-over") this.finishRound();
      else this.hideResults();
    }

    const base1 = this.baselines.p1 ?? flow?.calibrationBaseline ?? FALLBACK_BASELINE;
    const base2 = this.baselines.p2 ?? base1;
    const camInput: Record<CameraSlot, HurdleInputState> = { p1: KB_RUN, p2: KB_RUN };
    if (!keyboard) {
      const c1 = this.cadence.p1.update(poses.p1 ?? ctx.pose?.() ?? null, base1, now);
      const c2 = this.cadence.p2.update(poses.p2, base2, now);
      camInput.p1 = { speed01: c1.speed01, cadenceHz: c1.cadenceHz, justJumped: false, airborne: false, tracked: c1.tracked, source: "pose" };
      camInput.p2 = { speed01: c2.speed01, cadenceHz: c2.cadenceHz, justJumped: false, airborne: false, tracked: c2.tracked, source: "pose" };
    }

    if (phase === "play" && this.sim) {
      const runners: RelayInput["runners"] = {};
      for (const s of this.sim.slots) runners[s] = camInput[this.playerCount <= 1 ? (poses.p1 ? "p1" : poses.p2 ? "p2" : "p1") : cameraSlotFor(s, this.playerCount)];
      const pass = this.kbPassQueued;
      this.kbPassQueued = false;
      const handoffPoses = this.handoffPoses(poses);
      const events = this.sim.step(dtMs / 1000, { runners, poses: handoffPoses, keyboardPass: pass });
      for (const e of events) this.onEvent(e);
      if (this.sim.isOver && !this.ended) {
        this.ended = true;
        this.summary = this.sim.summary();
        flow?.endRound(now);
      }
    } else {
      this.kbPassQueued = false;
    }

    const st = this.sim?.state() ?? null;
    const racing = !!this.sim && (phase === "play" || phase === "paused" || phase === "round-over");
    this.renderer.update(dtMs, { state: st, playerCount: this.playerCount, racing, approaching: this.approaching && st?.phase === "leg" });
    const active = st?.activeRunner;
    const speed01 = active ? (camInput[this.playerCount <= 1 ? "p1" : cameraSlotFor(active, this.playerCount)]?.speed01 ?? 0) : 0;
    this.hud.update(dtMs, {
      phase,
      state: st,
      playerCount: this.playerCount,
      slots: this.sim ? [...this.sim.slots] : [],
      legSplitsSec: this.splits,
      currentLegElapsedSec: st ? Math.max(0, st.elapsedSec - this.legStartElapsed) : 0,
      difficulty: this.difficulty,
      speed01,
      summary: this.summary,
      calib: this.playerCount >= 2 && this.dualState ? { p1: this.dualState.p1Progress01, p2: this.dualState.p2Progress01 } : null,
    });
    this.publish(phase);
  }

  /** Poses for the handoff: outgoing and incoming relay slots mapped onto camera slots. */
  private handoffPoses(poses: { p1: StagePose | null; p2: StagePose | null }): RelayPoses {
    const sim = this.sim;
    if (!sim) return {};
    if (this.playerCount <= 1) {
      const solo = poses.p1 ?? poses.p2;
      return { p1: solo };
    }
    const out: RelayPoses = {};
    for (const s of sim.slots) out[s] = poses[cameraSlotFor(s, this.playerCount)];
    return out;
  }

  private onEvent(e: PassTheBananaEvent): void {
    this.renderer?.handle(e, this.playerCount);
    this.audioKit?.handle(e);
    if (e.type === "approaching_handoff") this.approaching = true;
    if (e.type === "handoff_ready") {
      this.approaching = false;
      this.splits.push(this.sim ? this.sim.state().elapsedSec - this.legStartElapsed : 0);
    }
    if (e.type === "leg_started" && e.leg > 1 && this.sim) this.legStartElapsed = this.sim.state().elapsedSec;
    if (e.type === "relay_finished") this.splits.push(e.summary.legSplitsSec[e.summary.legSplitsSec.length - 1] ?? 0);
  }

  // ---- RL-3 ----
  private finishRound(): void {
    const finished = !!this.sim && this.sim.isOver;
    if (finished && this.sim && !this.summary) this.summary = this.sim.summary();
    if (this.recorder) {
      const r = this.recorder.observe("round-over", this.summary, finished);
      if (r) {
        this.lastRecord = r;
        if (r.records.some((x) => x.rankedUp)) this.ctx?.audio?.cue("sfx_rank_up");
      }
    }
    this.showResults();
  }

  private showResults(): void {
    const ctx = this.ctx;
    if (!ctx || this.resultsCard) return;
    const data = buildRelayResults(this.summary, this.lastRecord ?? this.recorder?.lastResult ?? null, ctx.progression ?? null, this.playerCount);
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

  private publish(phase: RoundPhase | null): void {
    const st = this.sim?.state() ?? null;
    (window as unknown as { __passTheBanana?: unknown }).__passTheBanana = {
      phase,
      playerCount: this.playerCount,
      difficulty: this.difficulty,
      state: st,
      summary: this.summary,
      recorded: this.lastRecord ? this.lastRecord.records.map((r) => ({ playerId: r.playerId, total: r.totalFitPoints, rankedUp: r.rankedUp, newBest: r.isNewPersonalBest })) : null,
      resultsCard: !!this.resultsCard,
      dual: this.dualState ? { p1: this.dualState.p1Progress01, p2: this.dualState.p2Progress01, bothReady: this.dualState.bothReady } : null,
    };
  }

  unmount(): void {
    this.disposed = true;
    this.generation++;
    cancelAnimationFrame(this.raf);
    window.removeEventListener("keydown", this.onKeyDown);
    this.audioKit?.stopMusic();
    this.renderer?.destroy();
    this.hud?.destroy();
    this.hideResults();
    this.renderer = null;
    this.hud = null;
    this.ctx = null;
    delete (window as unknown as { __passTheBanana?: unknown }).__passTheBanana;
  }
}
