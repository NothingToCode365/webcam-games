import type { DollPose, Point } from "./doll.ts";

/**
 * Pure wipe geometry for MESSY-12. No Pixi.
 * Both mitts are wipers; nothing picks a sponge hand.
 */

export interface MittGeometry {
  wrist: Point;
  wipe_center: Point;
  wipe_radius: number;
}

/** From public/art/sponge/manifest.json, sp_mitt. */
export const MITT: MittGeometry = {
  wrist: { x: 78, y: 30 },
  wipe_center: { x: 78, y: 116 },
  wipe_radius: 70,
};

export interface WipeCircle {
  x: number;
  y: number;
  radius: number;
}

/**
 * Each mitt's wipe circle in stage pixels. The mitt-local offset from the
 * wrist to wipe_center is mirrored for the screen-left arm (scale.x = -1),
 * rotated by the mitt's rotation (clockwise positive), and scaled by the
 * doll scale. The radius only scales.
 */
export function mittWipeCircles(
  pose: DollPose,
  mitt: MittGeometry = MITT,
): { left: WipeCircle; right: WipeCircle } {
  const circle = (side: "left" | "right"): WipeCircle => {
    const arm = pose.arms[side];
    const hand = arm.hand;
    let ox = (mitt.wipe_center.x - mitt.wrist.x) * pose.scale;
    const oy = (mitt.wipe_center.y - mitt.wrist.y) * pose.scale;
    if (arm.mirror) ox = -ox;
    const c = Math.cos(hand.rotation);
    const s = Math.sin(hand.rotation);
    return {
      x: hand.x + ox * c - oy * s,
      y: hand.y + ox * s + oy * c,
      radius: mitt.wipe_radius * pose.scale,
    };
  };
  return { left: circle("left"), right: circle("right") };
}
