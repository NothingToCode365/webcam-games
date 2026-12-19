import { PoseIndex, isVisible, type StagePose } from "../../tracking/types.ts";
import { ENGINEERING, TUNABLES } from "./tunables.ts";

export type HandoffTier = "perfect" | "good" | "assisted";
export type HandoffTrigger = "hand_touch" | "step_in" | "wave" | "keyboard" | "auto_assist";

export interface HandoffPoses {
  /** Outgoing (active) runner. */
  from: StagePose | null;
  /** Incoming runner who grabs the banana. */
  to: StagePose | null;
}

export interface HandoffInput extends HandoffPoses {
  dtSec: number;
  /** Space / Enter pressed this frame (keyboard testing). */
  keyboardPass?: boolean;
}

export interface HandoffDetection {
  passed: boolean;
  tier: HandoffTier | null;
  trigger: HandoffTrigger | null;
  /** Seconds since the handoff became ready. */
  elapsedS: number;
  /** Live cue state for the renderer. */
  stepInDwellS: number;
  inZone: boolean;
  waving: boolean;
  handTouch: boolean;
}

interface Body {
  cx: number;
  torso: number;
  shoulderY: number;
  wrists: { x: number; y: number }[];
}

function mid(a: { x: number; y: number }, b: { x: number; y: number }) {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

export function bodyOf(pose: StagePose | null): Body | null {
  if (!pose) return null;
  const ls = pose[PoseIndex.leftShoulder];
  const rs = pose[PoseIndex.rightShoulder];
  const lh = pose[PoseIndex.leftHip];
  const rh = pose[PoseIndex.rightHip];
  if (!isVisible(ls) || !isVisible(rs) || !isVisible(lh) || !isVisible(rh)) return null;
  const sh = mid(ls!, rs!);
  const hip = mid(lh!, rh!);
  const torso = Math.max(1, Math.hypot(hip.x - sh.x, hip.y - sh.y));
  const wrists: { x: number; y: number }[] = [];
  for (const i of [PoseIndex.leftWrist, PoseIndex.rightWrist]) {
    const w = pose[i];
    if (isVisible(w)) wrists.push({ x: w!.x, y: w!.y });
  }
  return { cx: (sh.x + hip.x) / 2, torso, shoulderY: sh.y, wrists };
}

export function inHandoffZone(cx: number): boolean {
  const z = TUNABLES.handoffZone;
  return Math.abs(cx - z.centerX) <= z.boxWidthPx / 2;
}

/** Closest wrist-to-wrist distance normalized by average torso height, or null if unavailable. */
export function handDistanceNorm(a: Body, b: Body): number | null {
  if (!a.wrists.length || !b.wrists.length) return null;
  let best = Infinity;
  for (const wa of a.wrists) for (const wb of b.wrists) best = Math.min(best, Math.hypot(wa.x - wb.x, wa.y - wb.y));
  return best / ((a.torso + b.torso) / 2);
}

export function tierForTime(elapsedS: number): HandoffTier {
  if (elapsedS <= ENGINEERING.perfectWindowS) return "perfect";
  if (elapsedS <= TUNABLES.handoff.smoothHandoffWindowS) return "good";
  return "assisted";
}

/**
 * Pure baton handoff detector. Call begin() when a leg reaches 100 m, then
 * update() every frame while the handoff is pending. The incoming runner can
 * grab the banana by touching hands with the outgoing runner in the centre
 * exchange zone, stepping into the zone (dwell step_in_dwell_s), or waving a
 * hand high (wrist above shoulder by wave_wrist_above_shoulder_norm and a
 * horizontal swing of wave_horizontal_swing_norm). Keyboard pass and the
 * auto-assist timeout (auto_assist_timeout_s) guarantee the relay never stalls.
 */
export class HandoffDetector {
  private active = false;
  private elapsedS = 0;
  private dwellS = 0;
  private waveMinX = Infinity;
  private waveMaxX = -Infinity;

  get isActive(): boolean {
    return this.active;
  }

  begin(): void {
    this.active = true;
    this.elapsedS = 0;
    this.dwellS = 0;
    this.resetWave();
  }

  reset(): void {
    this.active = false;
    this.elapsedS = 0;
    this.dwellS = 0;
    this.resetWave();
  }

  private resetWave(): void {
    this.waveMinX = Infinity;
    this.waveMaxX = -Infinity;
  }

  update(input: HandoffInput): HandoffDetection {
    const h = TUNABLES.handoff;
    const none: HandoffDetection = { passed: false, tier: null, trigger: null, elapsedS: this.elapsedS, stepInDwellS: this.dwellS, inZone: false, waving: false, handTouch: false };
    if (!this.active) return none;
    const dt = Math.max(0, input.dtSec);
    this.elapsedS += dt;

    const from = bodyOf(input.from);
    const to = bodyOf(input.to);

    // Step into the exchange zone (incoming runner), held for step_in_dwell_s.
    const inZone = !!to && inHandoffZone(to.cx);
    this.dwellS = inZone ? this.dwellS + dt : 0;
    const steppedIn = this.dwellS + 1e-9 >= h.stepInDwellS;

    // Hand touch between outgoing and incoming runner, in the centre zone.
    let handTouch = false;
    if (from && to) {
      const d = handDistanceNorm(from, to);
      const nearCentre = inHandoffZone(to.cx) || inHandoffZone(from.cx) || inHandoffZone((to.cx + from.cx) / 2);
      handTouch = d !== null && d <= ENGINEERING.handTouchDistanceNorm && nearCentre;
    }

    // Wave to grab: incoming runner raises a wrist above the shoulder and swings it sideways.
    let waving = false;
    if (h.waveToGrabEnabled && to) {
      const raised = to.wrists.filter((w) => (to.shoulderY - w.y) / to.torso >= h.waveWristAboveShoulderNorm);
      if (raised.length) {
        for (const w of raised) {
          const nx = (w.x - to.cx) / to.torso;
          this.waveMinX = Math.min(this.waveMinX, nx);
          this.waveMaxX = Math.max(this.waveMaxX, nx);
        }
        waving = this.waveMaxX - this.waveMinX >= h.waveHorizontalSwingNorm;
      }
    } else if (!to) {
      this.resetWave();
    }

    let trigger: HandoffTrigger | null = null;
    if (input.keyboardPass) trigger = "keyboard";
    else if (handTouch) trigger = "hand_touch";
    else if (steppedIn) trigger = "step_in";
    else if (waving) trigger = "wave";
    else if (this.elapsedS + 1e-9 >= h.autoAssistTimeoutS) trigger = "auto_assist";

    const det: HandoffDetection = { passed: !!trigger, tier: null, trigger, elapsedS: this.elapsedS, stepInDwellS: this.dwellS, inZone, waving, handTouch };
    if (trigger) {
      det.tier = trigger === "auto_assist" ? "assisted" : tierForTime(this.elapsedS);
      this.active = false;
    }
    return det;
  }
}
