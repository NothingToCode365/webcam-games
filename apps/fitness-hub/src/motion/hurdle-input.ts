import type { CalibrationBaseline } from "../tracking/calibration.ts";
import type { StagePose } from "../tracking/types.ts";
import type { Difficulty } from "../hub/registry.ts";
import { JumpDetector, type JumpConfig } from "./jump.ts";
import { RunCadenceDetector, type RunCadenceConfig } from "./run-cadence.ts";

export interface HurdleInputState {
  speed01: number;
  cadenceHz: number;
  justJumped: boolean;
  airborne: boolean;
  tracked: boolean;
  source: "pose" | "keyboard";
}

export interface KeyboardHurdleConfig {
  /** Cadence reported while a run key is held or auto-run is on, steps per second. */
  keyboardCadenceHz: number;
  /** How long a keyboard jump stays airborne. */
  keyboardAirborneMs: number;
}

export const DEFAULT_KEYBOARD_HURDLE: KeyboardHurdleConfig = { keyboardCadenceHz: 3, keyboardAirborneMs: 400 };

export type HurdleKey = "jump" | "run" | "autoRun";

/** Space / ArrowUp = jump, ArrowRight / W = run while held, R = toggle auto-run. */
export function hurdleKey(key: string): HurdleKey | null {
  switch (key) {
    case " ":
    case "Spacebar":
    case "ArrowUp":
      return "jump";
    case "ArrowRight":
    case "w":
    case "W":
      return "run";
    case "r":
    case "R":
      return "autoRun";
    default:
      return null;
  }
}

export class KeyboardHurdleAdapter {
  readonly config: KeyboardHurdleConfig;
  private jumpQueued = false;
  private jumpAtMs: number | null = null;
  private runHeld = false;
  private autoRun = false;

  constructor(config: Partial<KeyboardHurdleConfig> = {}) {
    this.config = { ...DEFAULT_KEYBOARD_HURDLE, ...config };
  }

  get autoRunning(): boolean {
    return this.autoRun;
  }

  keyDown(key: string, repeat = false): boolean {
    const k = hurdleKey(key);
    if (!k) return false;
    if (repeat) return true;
    if (k === "jump") this.jumpQueued = true;
    else if (k === "run") this.runHeld = true;
    else this.autoRun = !this.autoRun;
    return true;
  }

  keyUp(key: string): boolean {
    const k = hurdleKey(key);
    if (!k) return false;
    if (k === "run") this.runHeld = false;
    return true;
  }

  /** Sample the keyboard state at tMs. justJumped is true once per press. */
  update(tMs: number): HurdleInputState {
    let justJumped = false;
    if (this.jumpQueued) {
      this.jumpQueued = false;
      justJumped = true;
      this.jumpAtMs = tMs;
    }
    const running = this.runHeld || this.autoRun;
    return {
      speed01: running ? 1 : 0,
      cadenceHz: running ? this.config.keyboardCadenceHz : 0,
      justJumped,
      airborne: this.jumpAtMs !== null && tMs - this.jumpAtMs < this.config.keyboardAirborneMs,
      tracked: true,
      source: "keyboard",
    };
  }

  reset(): void {
    this.jumpQueued = false;
    this.jumpAtMs = null;
    this.runHeld = false;
    this.autoRun = false;
  }
}

/**
 * Merges pose and keyboard, like DodgeInput. With preferKeyboard the keyboard state is always used.
 * Otherwise pose drives the state while tracked; jumps and running from the keyboard are still
 * merged in, so a keyboard press works as a fallback even while the camera sees the player.
 */
export class HurdleInput {
  readonly jump: JumpDetector;
  readonly cadence: RunCadenceDetector;
  readonly keyboard: KeyboardHurdleAdapter;
  private readonly preferKeyboard: boolean;

  constructor(opts: { preferKeyboard?: boolean; difficulty?: Difficulty; jump?: Partial<JumpConfig>; cadence?: Partial<RunCadenceConfig>; keyboard?: Partial<KeyboardHurdleConfig> } = {}) {
    this.preferKeyboard = opts.preferKeyboard ?? false;
    const d = opts.difficulty ?? "family_standard";
    this.jump = new JumpDetector(d, opts.jump ?? {});
    this.cadence = new RunCadenceDetector(d, opts.cadence ?? {});
    this.keyboard = new KeyboardHurdleAdapter(opts.keyboard ?? {});
  }

  setDifficulty(d: Difficulty): void {
    this.jump.setDifficulty(d);
    this.cadence.setDifficulty(d);
  }

  keyDown(key: string, repeat = false): boolean {
    return this.keyboard.keyDown(key, repeat);
  }

  keyUp(key: string): boolean {
    return this.keyboard.keyUp(key);
  }

  update(pose: StagePose | null, baseline: CalibrationBaseline | null, tMs: number): HurdleInputState {
    const kb = this.keyboard.update(tMs);
    if (this.preferKeyboard) return kb;
    const j = this.jump.update(pose, baseline, tMs);
    const c = this.cadence.update(pose, baseline, tMs);
    const tracked = j.tracked || c.tracked;
    const kbActive = kb.speed01 > 0 || kb.justJumped || kb.airborne;
    if (!tracked && !kbActive) {
      return { speed01: c.speed01, cadenceHz: c.cadenceHz, justJumped: false, airborne: j.airborne, tracked: false, source: "pose" };
    }
    const useKbMotion = kb.speed01 > 0;
    return {
      speed01: useKbMotion ? Math.max(kb.speed01, c.speed01) : c.speed01,
      cadenceHz: useKbMotion ? Math.max(kb.cadenceHz, c.cadenceHz) : c.cadenceHz,
      justJumped: j.justJumped || kb.justJumped,
      airborne: j.airborne || kb.airborne,
      tracked: tracked || kbActive,
      source: !tracked || (kbActive && !j.justJumped && c.speed01 === 0) ? "keyboard" : "pose",
    };
  }

  reset(): void {
    this.jump.reset();
    this.cadence.reset();
    this.keyboard.reset();
  }
}
