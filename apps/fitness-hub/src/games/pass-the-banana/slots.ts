import { RELAY_SLOTS, type RelaySlot } from "./tunables.ts";

export type CameraSlot = "p1" | "p2";

/**
 * Maps a relay runner slot to one of the two live camera slots (F-6: left = p1, right = p2).
 * Solo: the single player uses the left slot if present, otherwise whichever is tracked.
 * 2P+: even relay slots (P1, P3) stand on the left, odd slots (P2, P4) on the right, so in a
 * 3P/4P relay the next family member steps into the other side's exchange position.
 */
export function cameraSlotFor(slot: RelaySlot, playerCount: number): CameraSlot {
  if (playerCount <= 1) return "p1";
  return RELAY_SLOTS.indexOf(slot) % 2 === 0 ? "p1" : "p2";
}

export function slotLabel(slot: RelaySlot): string {
  return "P" + (RELAY_SLOTS.indexOf(slot) + 1);
}

export const SLOT_COLORS: Record<RelaySlot, number> = { p1: 0xff6f61, p2: 0x4fb3f6, p3: 0xffd166, p4: 0x4ade80 };

/** Side of the stage where a relay slot's runner stands (for spotlight / baton placement). */
export function sideXFor(slot: RelaySlot, playerCount: number): number {
  if (playerCount <= 1) return 960;
  return cameraSlotFor(slot, playerCount) === "p1" ? 650 : 1270;
}
