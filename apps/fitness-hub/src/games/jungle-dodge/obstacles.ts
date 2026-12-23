import type { LaneIndex } from "../../tracking/lanes.ts";
import type { ObstacleKind } from "./tunables.ts";

export type PlayerAction = "duck" | "sidestep";

export interface ObstacleDef {
  kind: ObstacleKind;
  action: PlayerAction;
  /** Lanes covered by a low barrier. Empty for gates. */
  blockedLanes: readonly LaneIndex[];
  /** Split gate open side. */
  openSide: "left" | "right" | null;
}

export const OBSTACLE_KINDS: readonly ObstacleKind[] = [
  "crouch_gate",
  "low_barrier_1lane",
  "low_barrier_2lane",
  "split_gate_left_open",
  "split_gate_right_open",
];

/** All concrete variants the spawner can choose from. */
export const OBSTACLE_VARIANTS: readonly ObstacleDef[] = [
  { kind: "crouch_gate", action: "duck", blockedLanes: [], openSide: null },
  { kind: "low_barrier_1lane", action: "sidestep", blockedLanes: [0], openSide: null },
  { kind: "low_barrier_1lane", action: "sidestep", blockedLanes: [1], openSide: null },
  { kind: "low_barrier_1lane", action: "sidestep", blockedLanes: [2], openSide: null },
  { kind: "low_barrier_2lane", action: "sidestep", blockedLanes: [0, 1], openSide: null },
  { kind: "low_barrier_2lane", action: "sidestep", blockedLanes: [1, 2], openSide: null },
  { kind: "split_gate_left_open", action: "sidestep", blockedLanes: [], openSide: "left" },
  { kind: "split_gate_right_open", action: "sidestep", blockedLanes: [], openSide: "right" },
];

export function weightKey(kind: ObstacleKind): "crouch_gate" | "low_barrier_1lane" | "low_barrier_2lane" | "split_gate" {
  return kind.startsWith("split_gate") ? "split_gate" : (kind as "crouch_gate" | "low_barrier_1lane" | "low_barrier_2lane");
}

/**
 * Split gates are judged by hip position: left_open is clean when the hip midpoint is left of
 * centre (x < 960 at the Action Line), right_open when right of centre. In lane widths from the
 * centre that is normalizedX < 0 or > 0.
 */
export function splitSideOf(normalizedX: number, lane: LaneIndex): "left" | "right" {
  if (normalizedX < 0) return "left";
  if (normalizedX > 0) return "right";
  // Exactly on the centre line: fall back to lane (centre counts as neither; treat as left).
  return lane === 2 ? "right" : "left";
}

/** Lanes from which an obstacle can be cleared (used by reachability and telegraph cues). */
export function safeLanes(def: Pick<ObstacleDef, "kind" | "blockedLanes" | "openSide">): LaneIndex[] {
  switch (def.kind) {
    case "crouch_gate":
      return [0, 1, 2];
    case "low_barrier_1lane":
    case "low_barrier_2lane":
      return ([0, 1, 2] as LaneIndex[]).filter((l) => !def.blockedLanes.includes(l));
    case "split_gate_left_open":
      return [0, 1];
    case "split_gate_right_open":
      return [1, 2];
  }
}

/** True when a non-crouch obstacle leaves at least one lane open. */
export function leavesOpenLane(def: Pick<ObstacleDef, "kind" | "blockedLanes" | "openSide">): boolean {
  return def.kind === "crouch_gate" || safeLanes(def).length > 0;
}
