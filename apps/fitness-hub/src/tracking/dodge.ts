import type { CalibrationBaseline } from "./calibration.ts";
import { CrouchDetector, type CrouchConfig } from "./crouch.ts";
import { LaneDetector, type LaneConfig, type LaneCount, type LaneIndex } from "./lanes.ts";
import type { StagePose } from "./types.ts";

/** Combined lateral + crouch state consumed identically by Jungle Dodge and Pass the Banana. */
export interface DodgeState {
  lane: LaneIndex;
  crouching: boolean;
  crouchRatio: number;
  normalizedX: number;
  /** False when neither pose nor recent keyboard input drives the state. For keyboard input this is always true. */
  tracked: boolean;
  source: "pose" | "keyboard";
}

export interface DodgeConfig {
  lanes?: Partial<LaneConfig>;
  crouch?: Partial<CrouchConfig>;
}

/** Pose-driven controller: LaneDetector + CrouchDetector. */
export class DodgeController {
  readonly lanes: LaneDetector;
  readonly crouch: CrouchDetector;

  constructor(config: DodgeConfig = {}) {
    this.lanes = new LaneDetector(config.lanes ?? {});
    this.crouch = new CrouchDetector(config.crouch ?? {});
  }

  update(pose: StagePose | null, baseline: CalibrationBaseline | null, tMs: number): DodgeState {
    const l = this.lanes.update(pose, baseline, tMs);
    const c = this.crouch.update(pose, baseline, tMs);
    return {
      lane: l.lane,
      crouching: c.crouching,
      crouchRatio: c.crouchRatio,
      normalizedX: l.normalizedX,
      tracked: l.tracked || c.tracked,
      source: "pose",
    };
  }

  reset(): void {
    this.lanes.reset();
    this.crouch.reset();
  }
}

export type DodgeKey = "left" | "right" | "crouch";

/** ArrowLeft/A = left, ArrowRight/D = right, ArrowDown/S = crouch (held). */
export function dodgeKey(key: string): DodgeKey | null {
  switch (key) {
    case "ArrowLeft":
    case "a":
    case "A":
      return "left";
    case "ArrowRight":
    case "d":
    case "D":
      return "right";
    case "ArrowDown":
    case "s":
    case "S":
      return "crouch";
    default:
      return null;
  }
}

/**
 * Keyboard adapter producing the same DodgeState.
 * Left/right step one lane per press (key repeats ignored) and clamp at the outer lanes.
 * Crouch is held while ArrowDown/S is down.
 */
export class KeyboardDodgeAdapter {
  readonly laneCount: LaneCount;
  private lane: LaneIndex;
  private crouching = false;
  private leftLane: LaneIndex;
  private rightLane: LaneIndex;

  constructor(laneCount: LaneCount = 3) {
    this.laneCount = laneCount;
    this.leftLane = 0;
    this.rightLane = laneCount === 3 ? 2 : 1;
    this.lane = laneCount === 3 ? 1 : 0;
  }

  get state(): DodgeState {
    return {
      lane: this.lane,
      crouching: this.crouching,
      crouchRatio: this.crouching ? 1 : 0,
      normalizedX: this.laneCount === 3 ? this.lane - 1 : this.lane === 0 ? -0.5 : 0.5,
      tracked: true,
      source: "keyboard",
    };
  }

  /** Key pressed. repeat = KeyboardEvent.repeat. Returns true if the key was a dodge key. */
  keyDown(key: string, repeat = false): boolean {
    const k = dodgeKey(key);
    if (!k) return false;
    if (k === "crouch") {
      this.crouching = true;
    } else if (!repeat) {
      if (k === "left") this.lane = Math.max(this.leftLane, this.lane - 1) as LaneIndex;
      else this.lane = Math.min(this.rightLane, this.lane + 1) as LaneIndex;
    }
    return true;
  }

  keyUp(key: string): boolean {
    const k = dodgeKey(key);
    if (!k) return false;
    if (k === "crouch") this.crouching = false;
    return true;
  }

  reset(): void {
    this.lane = this.laneCount === 3 ? 1 : 0;
    this.crouching = false;
  }
}

/**
 * Picks pose or keyboard state. With preferKeyboard (input=keyboard) the keyboard state is
 * always used. Otherwise the pose state is used while the pose is tracked; when the pose is
 * lost and a dodge key has been pressed, the keyboard state is used as a fallback.
 */
export class DodgeInput {
  readonly pose: DodgeController;
  readonly keyboard: KeyboardDodgeAdapter;
  private keyboardUsed = false;
  private readonly preferKeyboard: boolean;

  constructor(opts: { preferKeyboard?: boolean; laneCount?: LaneCount; config?: DodgeConfig } = {}) {
    this.preferKeyboard = opts.preferKeyboard ?? false;
    const laneCount = opts.laneCount ?? opts.config?.lanes?.laneCount ?? 3;
    this.pose = new DodgeController({ ...opts.config, lanes: { ...opts.config?.lanes, laneCount } });
    this.keyboard = new KeyboardDodgeAdapter(laneCount);
  }

  keyDown(key: string, repeat: boolean, _tMs: number): boolean {
    const used = this.keyboard.keyDown(key, repeat);
    if (used) this.keyboardUsed = true;
    return used;
  }

  keyUp(key: string): boolean {
    return this.keyboard.keyUp(key);
  }

  update(pose: StagePose | null, baseline: CalibrationBaseline | null, tMs: number): DodgeState {
    if (this.preferKeyboard) return this.keyboard.state;
    const p = this.pose.update(pose, baseline, tMs);
    if (!p.tracked && this.keyboardUsed) return this.keyboard.state;
    return p;
  }

  reset(): void {
    this.pose.reset();
    this.keyboard.reset();
    this.keyboardUsed = false;
  }
}
