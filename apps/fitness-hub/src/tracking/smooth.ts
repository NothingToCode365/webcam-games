import { MIN_VISIBILITY, type StageLandmark, type StagePose } from "./types.ts";

/** Default time constant: ~40 ms smooths jitter without adding much lag at 30 fps. */
export const DEFAULT_TAU_MS = 40;

/** If a landmark stays invisible longer than this, its next sighting snaps instead of easing from a stale position. */
export const STALE_RESET_MS = 500;

export interface SmootherOptions {
  tauMs?: number;
  minVisibility?: number;
  staleResetMs?: number;
}

interface LandmarkState {
  x: number;
  y: number;
  z: number;
  lastVisibleMs: number;
}

/**
 * Time-based exponential moving average over a 33-landmark pose,
 * with per-landmark visibility gating:
 * - an invisible/occluded landmark never moves the smoothed position; the last valid position is held
 *   and only its visibility is updated, so consumers can see it is occluded;
 * - a landmark that was invisible for longer than staleResetMs snaps to its new position.
 * Frame-rate independent: alpha = 1 - exp(-dt / tau).
 */
export class PoseSmoother {
  private state: (LandmarkState | null)[] | null = null;
  private timeMs: number | null = null;
  private readonly tauMs: number;
  private readonly minVisibility: number;
  private readonly staleResetMs: number;

  constructor(opts: SmootherOptions = {}) {
    this.tauMs = opts.tauMs ?? DEFAULT_TAU_MS;
    this.minVisibility = opts.minVisibility ?? MIN_VISIBILITY;
    this.staleResetMs = opts.staleResetMs ?? STALE_RESET_MS;
  }

  filter(pose: StagePose, tMs: number): StageLandmark[] {
    const dt = this.timeMs === null ? 0 : Math.max(0, tMs - this.timeMs);
    this.timeMs = tMs;
    const a = this.tauMs <= 0 ? 1 : 1 - Math.exp(-dt / this.tauMs);

    if (this.state === null || this.state.length !== pose.length) {
      this.state = pose.map(() => null);
    }
    const state = this.state;

    return pose.map((l, i) => {
      const prev = state[i] ?? null;
      const visible = l.visibility >= this.minVisibility;
      if (!visible) {
        if (prev) return { x: prev.x, y: prev.y, z: prev.z, visibility: l.visibility };
        return { x: l.x, y: l.y, z: l.z, visibility: l.visibility };
      }
      if (!prev || tMs - prev.lastVisibleMs > this.staleResetMs) {
        state[i] = { x: l.x, y: l.y, z: l.z, lastVisibleMs: tMs };
        return { x: l.x, y: l.y, z: l.z, visibility: l.visibility };
      }
      const next = {
        x: prev.x + a * (l.x - prev.x),
        y: prev.y + a * (l.y - prev.y),
        z: prev.z + a * (l.z - prev.z),
        lastVisibleMs: tMs,
      };
      state[i] = next;
      return { x: next.x, y: next.y, z: next.z, visibility: l.visibility };
    });
  }

  reset(): void {
    this.state = null;
    this.timeMs = null;
  }
}

/**
 * One smoother per tracked identity. When the active player changes (the foreground
 * filter switches or drops), call use() with the new key so smoothing restarts
 * instead of blending two different people.
 */
export class KeyedPoseSmoother {
  private key: string | null = null;
  private readonly smoother: PoseSmoother;

  constructor(opts: SmootherOptions = {}) {
    this.smoother = new PoseSmoother(opts);
  }

  use(key: string | null): void {
    if (key !== this.key) {
      this.key = key;
      this.smoother.reset();
    }
  }

  filter(pose: StagePose, tMs: number): StageLandmark[] {
    return this.smoother.filter(pose, tMs);
  }

  reset(): void {
    this.key = null;
    this.smoother.reset();
  }
}
