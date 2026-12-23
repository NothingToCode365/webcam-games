import type { Scene } from "../dev.ts";
import { StandingCalibrator, type CalibrationBaseline, type CalibrationState } from "../tracking/calibration.ts";
import type { StagePose } from "../tracking/types.ts";

export type RoundPhase = "calibrate" | "countdown" | "play" | "paused" | "round-over";

export type CountdownStep = "3" | "2" | "1" | "GO!";

export type RoundEvent =
  | { type: "phase_changed"; from: RoundPhase; to: RoundPhase; atMs: number }
  | { type: "countdown_tick"; step: CountdownStep; index: number; atMs: number }
  | { type: "calibrated"; baseline: CalibrationBaseline | null; atMs: number }
  | { type: "paused"; atMs: number }
  | { type: "resumed"; atMs: number }
  | { type: "round_ended"; atMs: number }
  | { type: "replay"; atMs: number }
  | { type: "exit"; atMs: number };

export interface RoundFlowConfig {
  /** Countdown numerals, from the Designer's ui-tunables.json countdown.steps. */
  countdownSteps: readonly CountdownStep[];
  /** Time each numeral is shown. */
  countdownStepMs: number;
  /** Extra time GO! stays on screen before play starts. */
  goHoldMs: number;
  /** Input lockout after entering round-over. */
  roundOverLockoutMs: number;
  /** Skip calibration and start at countdown (e.g. replay, or when a baseline already exists). */
  skipCalibration: boolean;
}

/** countdown.* from /workspace/messy/art/fitness-hub/hub/ui-tunables.json. */
export const DEFAULT_ROUND_FLOW: RoundFlowConfig = {
  countdownSteps: ["3", "2", "1", "GO!"],
  countdownStepMs: 1000,
  goHoldMs: 700,
  roundOverLockoutMs: 750,
  skipCalibration: false,
};

/** Debounced gesture pulses and keyboard actions for one update. */
export interface RoundInput {
  /** Active player's smoothed pose, used by calibration. */
  pose?: StagePose | null;
  /** armsOut hold completed (gesture detector pulse). */
  armsOut?: boolean;
  /** handsUp hold completed (gesture detector pulse). */
  handsUp?: boolean;
  /** Enter / Space. */
  confirm?: boolean;
  /** P. */
  pause?: boolean;
  /** Escape / Backspace. */
  exit?: boolean;
}

/** Starting phase for a dev ?scene= value. */
export function startPhaseForScene(scene: Scene | null): RoundPhase | null {
  switch (scene) {
    case "calibrate":
      return "calibrate";
    case "play":
      return "play";
    case "results":
      return "round-over";
    default:
      return null;
  }
}

/**
 * Deterministic round flow shared by all four mini-games.
 *
 *   calibrate -> countdown (3, 2, 1, GO!) -> play <-> paused -> round-over
 *
 * - calibrate finishes when StandingCalibrator completes, or on confirm / armsOut is NOT a skip:
 *   calibration must complete (games may call skipToCountdown()).
 * - play -> paused on handsUp or P. paused -> play on armsOut or confirm. Escape exits from any phase.
 * - The game calls endRound() to finish. round-over ignores input for roundOverLockoutMs,
 *   then armsOut / confirm replays (back to countdown), handsUp exits.
 * - Paused time does not advance the countdown.
 */
export class RoundFlow {
  readonly config: RoundFlowConfig;
  readonly calibrator: StandingCalibrator;
  private phase: RoundPhase;
  private phaseStartMs: number | null = null;
  private countdownElapsedMs = 0;
  private lastTickIndex = -1;
  private lastMs: number | null = null;
  private pausedFrom: "play" | "countdown" = "play";
  private baseline: CalibrationBaseline | null = null;
  private calibrationState: CalibrationState;
  private roundOverAtMs: number | null = null;

  constructor(opts: { config?: Partial<RoundFlowConfig>; calibrator?: StandingCalibrator; scene?: Scene | null } = {}) {
    this.config = { ...DEFAULT_ROUND_FLOW, ...opts.config };
    this.calibrator = opts.calibrator ?? new StandingCalibrator();
    this.calibrationState = this.calibrator.current;
    const devStart = startPhaseForScene(opts.scene ?? null);
    this.phase = devStart ?? (this.config.skipCalibration ? "countdown" : "calibrate");
  }

  get current(): RoundPhase {
    return this.phase;
  }

  get calibration(): CalibrationState {
    return this.calibrationState;
  }

  get calibrationBaseline(): CalibrationBaseline | null {
    return this.baseline;
  }

  /** Current countdown label, or null outside countdown. */
  get countdownStep(): CountdownStep | null {
    if (this.phase !== "countdown") return null;
    const steps = this.config.countdownSteps;
    const i = Math.min(steps.length - 1, Math.floor(this.countdownElapsedMs / this.config.countdownStepMs));
    return steps[Math.max(0, i)] ?? null;
  }

  /** True while round-over still ignores input. */
  roundOverLocked(nowMs: number): boolean {
    return this.phase === "round-over" && this.roundOverAtMs !== null && nowMs - this.roundOverAtMs < this.config.roundOverLockoutMs;
  }

  /** Game reports the round is finished. */
  endRound(nowMs: number): RoundEvent[] {
    if (this.phase !== "play" && this.phase !== "paused") return [];
    const events: RoundEvent[] = [{ type: "round_ended", atMs: nowMs }];
    this.roundOverAtMs = nowMs;
    this.transition("round-over", nowMs, events);
    return events;
  }

  /**
   * Replay from round-over: back to countdown. Respects the round-over input
   * lockout (750 ms). Returns the emitted events, or [] when not allowed.
   */
  replay(nowMs: number): RoundEvent[] {
    if (this.phase !== "round-over" || this.roundOverLocked(nowMs)) return [];
    const events: RoundEvent[] = [{ type: "replay", atMs: nowMs }];
    this.calibrator.reset();
    this.calibrationState = this.calibrator.current;
    this.startCountdown(nowMs, events);
    return events;
  }

  /** Leave calibration early (e.g. keyboard confirm in dev). */
  skipToCountdown(nowMs: number): RoundEvent[] {
    if (this.phase !== "calibrate") return [];
    const events: RoundEvent[] = [];
    this.startCountdown(nowMs, events);
    return events;
  }

  update(nowMs: number, input: RoundInput = {}): RoundEvent[] {
    const events: RoundEvent[] = [];
    const dt = this.lastMs === null ? 0 : Math.max(0, nowMs - this.lastMs);
    this.lastMs = nowMs;
    if (this.phaseStartMs === null) {
      this.phaseStartMs = nowMs;
      if (this.phase === "round-over" && this.roundOverAtMs === null) this.roundOverAtMs = nowMs;
      if (this.phase === "countdown") this.emitCountdownTicks(nowMs, events);
    }

    const confirm = !!input.armsOut || !!input.confirm;
    const pauseKey = !!input.pause;
    const handsUp = !!input.handsUp;
    const exit = !!input.exit;

    if (exit && this.phase !== "round-over") {
      events.push({ type: "exit", atMs: nowMs });
      return events;
    }

    switch (this.phase) {
      case "calibrate": {
        this.calibrationState = this.calibrator.update(input.pose ?? null, nowMs);
        if (this.calibrationState.phase === "done") {
          this.baseline = this.calibrationState.baseline;
          events.push({ type: "calibrated", baseline: this.baseline, atMs: nowMs });
          this.startCountdown(nowMs, events);
        } else if (input.confirm) {
          // Keyboard fallback: Enter skips calibration (no baseline).
          this.startCountdown(nowMs, events);
        }
        break;
      }
      case "countdown": {
        if (handsUp || pauseKey) {
          this.pausedFrom = "countdown";
          events.push({ type: "paused", atMs: nowMs });
          this.transition("paused", nowMs, events);
          break;
        }
        this.countdownElapsedMs += dt;
        this.emitCountdownTicks(nowMs, events);
        const steps = this.config.countdownSteps.length;
        const total = (steps - 1) * this.config.countdownStepMs + this.config.goHoldMs;
        if (this.countdownElapsedMs >= total) this.transition("play", nowMs, events);
        break;
      }
      case "play": {
        if (handsUp || pauseKey) {
          this.pausedFrom = "play";
          events.push({ type: "paused", atMs: nowMs });
          this.transition("paused", nowMs, events);
        }
        break;
      }
      case "paused": {
        if (confirm) {
          events.push({ type: "resumed", atMs: nowMs });
          this.transition(this.pausedFrom, nowMs, events);
          if (this.pausedFrom === "countdown") this.emitCountdownTicks(nowMs, events, true);
        }
        break;
      }
      case "round-over": {
        if (this.roundOverLocked(nowMs)) break;
        if (exit || handsUp) {
          events.push({ type: "exit", atMs: nowMs });
        } else if (confirm) {
          events.push({ type: "replay", atMs: nowMs });
          this.calibrator.reset();
          this.calibrationState = this.calibrator.current;
          this.startCountdown(nowMs, events);
        }
        break;
      }
    }
    return events;
  }

  private startCountdown(nowMs: number, events: RoundEvent[]): void {
    this.countdownElapsedMs = 0;
    this.lastTickIndex = -1;
    this.transition("countdown", nowMs, events);
    this.emitCountdownTicks(nowMs, events);
  }

  private emitCountdownTicks(nowMs: number, events: RoundEvent[], silent = false): void {
    const steps = this.config.countdownSteps;
    const i = Math.min(steps.length - 1, Math.floor(this.countdownElapsedMs / this.config.countdownStepMs));
    if (i > this.lastTickIndex) {
      for (let k = this.lastTickIndex + 1; k <= i; k++) {
        if (!silent) events.push({ type: "countdown_tick", step: steps[k]!, index: k, atMs: nowMs });
      }
      this.lastTickIndex = i;
    }
  }

  private transition(to: RoundPhase, nowMs: number, events: RoundEvent[]): void {
    if (to === this.phase) return;
    const from = this.phase;
    this.phase = to;
    this.phaseStartMs = nowMs;
    events.push({ type: "phase_changed", from, to, atMs: nowMs });
  }
}
