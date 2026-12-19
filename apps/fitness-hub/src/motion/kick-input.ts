import type { CalibrationBaseline } from "../tracking/calibration.ts";
import type { StagePose } from "../tracking/types.ts";
import type { Difficulty } from "../hub/registry.ts";
import { KickDetector, type KickConfig, type KickFoot, type KickLimb } from "./kick.ts";

export interface KickInputState {
  justKicked: boolean;
  /** -1 = left .. 0 = centre .. +1 = right. */
  aimDir: number;
  power01: number;
  foot: KickFoot | null;
  limb: KickLimb | null;
  tracked: boolean;
  source: "pose" | "keyboard";
}

export interface KeyboardKickConfig {
  /** Power reported for keyboard kicks. */
  keyboardPower01: number;
}

export const DEFAULT_KEYBOARD_KICK: KeyboardKickConfig = { keyboardPower01: 0.7 };

export type KickKey = "center" | "left" | "right";

/** Space / ArrowUp = centre kick, ArrowLeft / A = aim left + kick, ArrowRight / D = aim right + kick. */
export function kickKey(key: string): KickKey | null {
  switch (key) {
    case " ":
    case "Spacebar":
    case "ArrowUp":
      return "center";
    case "ArrowLeft":
    case "a":
    case "A":
      return "left";
    case "ArrowRight":
    case "d":
    case "D":
      return "right";
    default:
      return null;
  }
}

export class KeyboardKickAdapter {
  readonly config: KeyboardKickConfig;
  private queued: KickKey | null = null;

  constructor(config: Partial<KeyboardKickConfig> = {}) {
    this.config = { ...DEFAULT_KEYBOARD_KICK, ...config };
  }

  keyDown(key: string, repeat = false): boolean {
    const k = kickKey(key);
    if (!k) return false;
    if (!repeat) this.queued = k;
    return true;
  }

  keyUp(_key: string): boolean {
    return kickKey(_key) !== null;
  }

  /** Sample the keyboard at tMs. justKicked is true once per press. */
  update(_tMs: number): KickInputState {
    const k = this.queued;
    this.queued = null;
    return {
      justKicked: k !== null,
      aimDir: k === "left" ? -1 : k === "right" ? 1 : 0,
      power01: k !== null ? this.config.keyboardPower01 : 0,
      foot: null,
      limb: null,
      tracked: true,
      source: "keyboard",
    };
  }

  reset(): void {
    this.queued = null;
  }
}

/**
 * Merges pose (KickDetector) and keyboard, like DodgeInput and HurdleInput. With preferKeyboard the
 * keyboard state is always used. Otherwise pose drives the state while tracked, and a keyboard
 * kick is merged in as a fallback. If the pose is lost and the keyboard has been used, the
 * keyboard state is returned.
 */
export class KickInput {
  readonly pose: KickDetector;
  readonly keyboard: KeyboardKickAdapter;
  private readonly preferKeyboard: boolean;
  private keyboardUsed = false;

  constructor(opts: { preferKeyboard?: boolean; difficulty?: Difficulty; kick?: Partial<KickConfig>; keyboard?: Partial<KeyboardKickConfig> } = {}) {
    this.preferKeyboard = opts.preferKeyboard ?? false;
    this.pose = new KickDetector(opts.difficulty ?? "family_standard", opts.kick ?? {});
    this.keyboard = new KeyboardKickAdapter(opts.keyboard ?? {});
  }

  setDifficulty(d: Difficulty): void {
    this.pose.setDifficulty(d);
  }

  keyDown(key: string, repeat = false): boolean {
    const used = this.keyboard.keyDown(key, repeat);
    if (used) this.keyboardUsed = true;
    return used;
  }

  keyUp(key: string): boolean {
    return this.keyboard.keyUp(key);
  }

  update(pose: StagePose | null, baseline: CalibrationBaseline | null, tMs: number): KickInputState {
    const kb = this.keyboard.update(tMs);
    if (this.preferKeyboard) return kb;
    const p = this.pose.update(pose, baseline, tMs);
    if (kb.justKicked) return { ...kb, tracked: p.tracked || kb.tracked };
    if (!p.tracked && this.keyboardUsed) return kb;
    return {
      justKicked: p.justKicked,
      aimDir: p.aimDir,
      power01: p.power01,
      foot: p.foot,
      limb: p.limb,
      tracked: p.tracked,
      source: "pose",
    };
  }

  reset(): void {
    this.pose.reset();
    this.keyboard.reset();
    this.keyboardUsed = false;
  }
}
