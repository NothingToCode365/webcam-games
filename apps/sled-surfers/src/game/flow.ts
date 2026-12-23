import { GESTURES } from "./config.ts";
import { TUNABLES } from "./tunables.ts";
import type { Gestures } from "./gestures.ts";

export type Phase = "title" | "playing" | "paused" | "crashed" | "gameover";

/**
 * Run state machine.
 * title --arms out 1 s--> playing --hands up 1.2 s--> paused --arms out 1 s--> playing
 * playing --crash--> crashed --1.8 s--> title
 */
export class Flow {
  phase: Phase = "title";
  /** 0..1 start (or resume) hold. */
  startProgress = 0;
  /** 0..1 pause hold. */
  pauseProgress = 0;
  armsLostPrompt = false;
  private crashMs = 0;
  private overMs = 0;
  /** True when the current run began from the Run over card. */
  restartedByPlayAgain = false;
  /** Hands must come down after pausing before the pause gesture can fire again. */

  update(g: Gestures, dtMs: number, armsLost: boolean): void {
    this.armsLostPrompt = false;
    switch (this.phase) {
      case "title": {
        this.startProgress = holdOrDrain(this.startProgress, g.armsOut, dtMs, GESTURES.startHoldMs);
        if (this.startProgress >= 1) this.enter("playing");
        break;
      }
      case "playing": {
        this.armsLostPrompt = armsLost;
        this.pauseProgress = g.handsUp ? Math.min(1, this.pauseProgress + dtMs / GESTURES.pauseHoldMs) : 0;
        if (this.pauseProgress >= 1) this.enter("paused");
        break;
      }
      case "paused": {
        this.startProgress = holdOrDrain(this.startProgress, g.armsOut, dtMs, GESTURES.resumeHoldMs);
        if (this.startProgress >= 1) this.enter("playing");
        break;
      }
      case "gameover": {
        this.overMs += dtMs;
        if (this.overMs < TUNABLES.lives.game_over.input_lockout_ms) {
          this.startProgress = 0;
          break;
        }
        this.startProgress = holdOrDrain(this.startProgress, g.armsOut, dtMs, TUNABLES.lives.game_over.replay_hold_ms);
        if (this.startProgress >= 1) this.restart();
        break;
      }
      case "crashed": {
        this.crashMs += dtMs;
        if (this.crashMs >= GESTURES.crashMs) this.enter("title");
        break;
      }
    }
  }

  crash(): void {
    if (this.phase === "playing") this.enter("crashed");
  }

  gameOver(): void {
    if (this.phase === "playing") {
      this.enter("gameover");
      this.overMs = 0;
    }
  }

  private restart(): void {
    this.enter("playing");
    this.restartedByPlayAgain = true;
  }

  get gameOverLocked(): boolean {
    return this.phase === "gameover" && this.overMs < TUNABLES.lives.game_over.input_lockout_ms;
  }

  /** Dev keyboard: Space/Enter toggles start, pause and resume. */
  command(cmd: "toggle"): void {
    if (cmd !== "toggle") return;
    if (this.phase === "gameover") {
      if (!this.gameOverLocked) this.restart();
      return;
    }
    if (this.phase === "title" || this.phase === "paused") this.enter("playing");
    else if (this.phase === "playing") this.enter("paused");
  }

  private enter(phase: Phase): void {
    this.phase = phase;
    this.startProgress = 0;
    this.pauseProgress = 0;
    this.crashMs = 0;
  }
}

function holdOrDrain(progress: number, held: boolean, dtMs: number, holdMs: number): number {
  if (held) return Math.min(1, progress + dtMs / holdMs);
  return Math.max(0, progress - dtMs / GESTURES.startDrainMs);
}
