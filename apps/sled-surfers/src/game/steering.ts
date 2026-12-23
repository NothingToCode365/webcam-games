import { PoseIndex, type Landmark } from "../tracking/types.ts";
import { STEERING } from "./config.ts";

export type SteerZone = "dead" | "steer" | "full" | "over" | "lost";
export type TiltSource = "wrists" | "elbows" | "shoulder-elbow";

export interface ArmTilt {
  /** Visual degrees on the mirrored image. Positive = right hand lower = steer right. */
  deg: number;
  source: TiltSource;
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** Maps a tilt angle to steer in -1..1. Dead zone, linear ramp, full lock, clamp. */
export function mapTiltToSteer(deg: number): number {
  const a = Math.abs(deg);
  const sign = deg < 0 ? -1 : 1;
  if (a < STEERING.deadZoneDeg) return 0;
  if (a >= STEERING.rampEndDeg) return sign;
  return sign * ((a - STEERING.deadZoneDeg) / (STEERING.rampEndDeg - STEERING.deadZoneDeg));
}

export function steerZone(deg: number, tracked: boolean): SteerZone {
  if (!tracked) return "lost";
  const a = Math.abs(deg);
  if (a < STEERING.deadZoneDeg) return "dead";
  if (a < STEERING.rampEndDeg) return "steer";
  if (a <= STEERING.fullLockEndDeg) return "full";
  return "over";
}

function seen(lm: readonly Landmark[], i: number): Landmark | null {
  const p = lm[i];
  return p && p.visibility >= STEERING.minVisibility ? p : null;
}

/**
 * Angle of the line from the image-left arm point to the image-right arm point.
 * Landmarks are normalized, so x is scaled by the aspect ratio to get the visual angle.
 * Positive when the screen-right point is lower.
 */
function lineAngle(a: Landmark, b: Landmark, aspect: number): number | null {
  const [left, right] = a.x <= b.x ? [a, b] : [b, a];
  const dx = (right.x - left.x) * aspect;
  const dy = right.y - left.y;
  // Arms hanging down give a near-vertical line; that is not a steering pose.
  if (dx < 0.05 || Math.abs(dy) > dx) return null; // steeper than 45°: arms down, not steering
  return (Math.atan2(dy, dx) * 180) / Math.PI;
}

/** Wrist-to-wrist tilt, falling back to elbow-to-elbow. Shoulders gate confidence. */
export function armTilt(lm: readonly Landmark[] | null, aspect: number = STEERING.cameraAspect): ArmTilt | null {
  if (!lm || lm.length === 0) return null;
  if (!seen(lm, PoseIndex.leftShoulder) || !seen(lm, PoseIndex.rightShoulder)) return null;
  const lw = seen(lm, PoseIndex.leftWrist);
  const rw = seen(lm, PoseIndex.rightWrist);
  const shoulderY = (lm[PoseIndex.leftShoulder]!.y + lm[PoseIndex.rightShoulder]!.y) / 2;
  // Both wrists well below the shoulders: arms hanging down, not held out.
  if (lw && rw && (lw.y + rw.y) / 2 - shoulderY > STEERING.armsDownDrop) return null;
  if (lw && rw) {
    const deg = lineAngle(lw, rw, aspect);
    if (deg !== null) return { deg, source: "wrists" };
  }
  const le = seen(lm, PoseIndex.leftElbow);
  const re = seen(lm, PoseIndex.rightElbow);
  if (le && re) {
    const deg = lineAngle(le, re, aspect);
    if (deg !== null) return { deg, source: "elbows" };
  }
  // One side only: the angle of that arm from its shoulder to its elbow (or wrist).
  for (const side of ["right", "left"] as const) {
    const shoulder = lm[side === "right" ? PoseIndex.rightShoulder : PoseIndex.leftShoulder]!;
    const outer =
      side === "right"
        ? (rw ?? re)
        : (lw ?? le);
    if (!outer) continue;
    const dx = Math.abs(outer.x - shoulder.x) * aspect;
    // Screen-right arm pointing down, or screen-left arm pointing up, means steer right.
    const outward = outer.x >= shoulder.x ? 1 : -1;
    const dy = (outer.y - shoulder.y) * outward;
    if (dx < 0.03) continue;
    return { deg: (Math.atan2(dy, dx) * 180) / Math.PI, source: "shoulder-elbow" };
  }
  return null;
}

/** Time-based EMA on the tilt angle. */
export class TiltSmoother {
  private value: number | null = null;
  private timeMs: number | null = null;

  push(sample: number, timestampMs: number): number {
    if (this.value === null || this.timeMs === null) {
      this.value = sample;
    } else {
      const dt = Math.max(0, (timestampMs - this.timeMs) / 1000);
      const alpha = 1 - Math.exp(-dt / STEERING.smoothingTauSeconds);
      this.value += alpha * (sample - this.value);
    }
    this.timeMs = timestampMs;
    return this.value;
  }

  reset(): void {
    this.value = null;
    this.timeMs = null;
  }
}

export interface SteerState {
  /** Smoothed tilt shown on the gauge. */
  tiltDeg: number;
  steer: number;
  zone: SteerZone;
  lost: boolean;
  lostMs: number;
  timeScale: number;
  source: TiltSource | null;
}

/** Per-frame steering: smooth the tilt, map it, and handle tracking loss. */
export class SteerTracker {
  private readonly smoother = new TiltSmoother();
  private missingSinceMs: number | null = null;
  private lastSeenMs: number | null = null;
  private steerAtLoss = 0;
  private tilt = 0;
  private steer = 0;
  state: SteerState = { tiltDeg: 0, steer: 0, zone: "dead", lost: false, lostMs: 0, timeScale: 1, source: null };

  update(lm: readonly Landmark[] | null, timestampMs: number, aspect: number = STEERING.cameraAspect): SteerState {
    const tilt = armTilt(lm, aspect);
    if (tilt) {
      this.missingSinceMs = null;
      this.lastSeenMs = timestampMs;
      this.tilt = this.smoother.push(tilt.deg, timestampMs);
      this.steer = mapTiltToSteer(this.tilt);
      this.steerAtLoss = this.steer;
      this.state = { tiltDeg: this.tilt, steer: this.steer, zone: steerZone(this.tilt, true), lost: false, lostMs: 0, timeScale: 1, source: tilt.source };
      return this.state;
    }
    if (this.missingSinceMs === null) this.missingSinceMs = this.lastSeenMs ?? timestampMs;
    const missingMs = timestampMs - this.missingSinceMs;
    const lost = missingMs > STEERING.lostAfterMs;
    if (!lost) {
      this.state = { ...this.state, lost: false, lostMs: 0, timeScale: 1 };
      return this.state;
    }
    const decay = clamp(1 - (missingMs - STEERING.lostAfterMs) / STEERING.lostDecayMs, 0, 1);
    this.steer = this.steerAtLoss * decay;
    this.tilt *= decay;
    this.smoother.reset();
    this.state = {
      tiltDeg: this.tilt,
      steer: this.steer,
      zone: "lost",
      lost: true,
      lostMs: missingMs,
      timeScale: missingMs >= STEERING.slowAfterMs ? STEERING.lostTimeScale : 1,
      source: null,
    };
    return this.state;
  }

  reset(): void {
    this.smoother.reset();
    this.missingSinceMs = null;
    this.lastSeenMs = null;
    this.steerAtLoss = 0;
    this.tilt = 0;
    this.steer = 0;
    this.state = { tiltDeg: 0, steer: 0, zone: "dead", lost: false, lostMs: 0, timeScale: 1, source: null };
  }
}
