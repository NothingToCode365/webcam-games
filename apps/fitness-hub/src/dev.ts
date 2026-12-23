import type { GameId } from "./hub/registry.ts";
import { GAME_IDS } from "./hub/registry.ts";

export type InputMode = "camera" | "keyboard" | "mouse";
export const INPUT_MODES: readonly InputMode[] = ["camera", "keyboard", "mouse"];

export type Scene = "hub" | "calibrate" | "play" | "results";
export const SCENES: readonly Scene[] = ["hub", "calibrate", "play", "results"];

export interface DevOptions {
  input: InputMode;
  /** ?pose=fixture: deterministic pose input for headless tests (F-2 consumes it). */
  fixture: boolean;
  /** ?pose=fixture2p: two synthetic players (F-6). */
  fixture2p: boolean;
  /** ?game=...: open a game route directly. */
  game: GameId | null;
  /** ?scene=hub|calibrate|play|results: jump to a scene (F-3 round flow consumes it). */
  scene: Scene | null;
  debug: boolean;
}

function pick<T extends string>(value: string | null, allowed: readonly T[]): T | null {
  return value !== null && (allowed as readonly string[]).includes(value) ? (value as T) : null;
}

/**
 * URL harness flags. Honoured in dev and in the static build so the TV can be
 * tested with ?input=keyboard or ?debug=1 without a rebuild.
 * Unknown values fall back to the defaults (camera input, no game, no scene).
 */
export function devOptions(search: string): DevOptions {
  const q = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  return {
    input: pick(q.get("input"), INPUT_MODES) ?? "camera",
    fixture: q.get("pose") === "fixture" || q.get("pose") === "fixture2p",
    fixture2p: q.get("pose") === "fixture2p",
    game: pick(q.get("game"), GAME_IDS),
    scene: pick(q.get("scene"), SCENES),
    debug: q.get("debug") === "1",
  };
}

/** True when boot should not ask for the camera at all. */
export function skipsCamera(o: DevOptions): boolean {
  return o.input !== "camera" || o.fixture;
}

/**
 * Route the harness asks for on load, or null to honour the URL hash.
 * ?scene=hub wins; otherwise ?game=<id> opens that game. ?scene without ?game
 * stays on the hash route and is passed through to the mounted view.
 */
export function initialRouteOverride(o: DevOptions): { kind: "hub" } | { kind: "game"; game: GameId } | null {
  if (o.scene === "hub") return { kind: "hub" };
  if (o.game) return { kind: "game", game: o.game };
  return null;
}
