import { TUNABLES, type ModePhysics } from "./tunables.ts";

const DEG = Math.PI / 180;

export interface Body {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Rotation in radians. */
  rotation: number;
  /** Spin in radians per second. */
  spin: number;
}

export interface GravityProfile {
  gravity: number;
  apexScale: number;
  apexBand: number;
}

export function gravityProfile(p: ModePhysics): GravityProfile {
  return { gravity: p.gravity_px_s2, apexScale: p.apex_hang_gravity_scale, apexBand: p.apex_hang_vy_band_px_s };
}

/** Gravity acting now: scaled down while |vy| is inside the apex band. */
export function effectiveGravity(vy: number, g: GravityProfile): number {
  return Math.abs(vy) <= g.apexBand ? g.gravity * g.apexScale : g.gravity;
}

/** Semi-implicit Euler step with apex hang. Mutates and returns the body. */
export function stepProjectile<T extends Body>(b: T, dtMs: number, g: GravityProfile): T {
  const dt = dtMs / 1000;
  b.vy += effectiveGravity(b.vy, g) * dt;
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  b.rotation += b.spin * dt;
  return b;
}

export interface Half extends Body {
  /** -1 = left/upper half, +1 = right/lower half. */
  side: -1 | 1;
  /** 1 = opaque, 0 = gone. */
  alpha: number;
}

const HALVES = TUNABLES.physics.sliced_halves;

/**
 * Two halves from a sliced entity. They separate perpendicular to the slice
 * direction: the split axis is the slice normal. Each half also gets the
 * upward split impulse.
 */
export function splitHalves(src: Body, sliceAngleRad: number): [Half, Half] {
  // Separation axis = slice normal (sin, -cos): a vertical cut (angle 90 deg)
  // splits the halves left/right; a horizontal cut splits them up/down.
  const nx = Math.sin(sliceAngleRad);
  const ny = -Math.cos(sliceAngleRad);
  const make = (side: -1 | 1): Half => ({
    x: src.x,
    y: src.y,
    vx: src.vx + side * HALVES.split_impulse_vx_px_s * nx,
    vy: src.vy + HALVES.split_impulse_vy_px_s + side * HALVES.split_impulse_vx_px_s * ny,
    rotation: src.rotation,
    spin: side * HALVES.spin_deg_s * DEG,
    side,
    alpha: 1,
  });
  return [make(-1), make(1)];
}

/**
 * Steps a half: full gravity (no apex hang), spin, and fade from
 * fade_start_y_px down to the bottom of the stage.
 */
export function stepHalf<T extends Half>(h: T, dtMs: number, gravity: number, stageHeight = TUNABLES.stage.design_height_px): T {
  const dt = dtMs / 1000;
  h.vy += gravity * dt;
  h.x += h.vx * dt;
  h.y += h.vy * dt;
  h.rotation += h.spin * dt;
  if (h.y >= HALVES.fade_start_y_px && h.vy > 0) {
    const k = (h.y - HALVES.fade_start_y_px) / Math.max(1, stageHeight - HALVES.fade_start_y_px);
    h.alpha = Math.max(0, Math.min(h.alpha, 1 - k));
  }
  return h;
}

export function halfGone(h: Half, stageHeight = TUNABLES.stage.design_height_px): boolean {
  return h.alpha <= 0 || (h.vy > 0 && h.y > stageHeight + 200);
}
