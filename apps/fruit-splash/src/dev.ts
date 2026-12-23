export type InputMode = "camera" | "mouse" | "keyboard";
export const INPUT_MODES: readonly InputMode[] = ["camera", "mouse", "keyboard"];

export type Scene = "title" | "toddler" | "arcade" | "roundover";
export const SCENES: readonly Scene[] = ["title", "toddler", "arcade", "roundover"];

export interface DevOptions {
  input: InputMode;
  /** ?pose=fixture: deterministic pose input for headless tests (FS-2 consumes it). */
  fixture: boolean;
  /** ?scene=...: jump straight to a screen for screenshot parity (FS-4/FS-6). */
  scene: Scene | null;
  debug: boolean;
}

/**
 * URL harness flags. Honoured in dev and in the static build so the TV can be
 * tested with ?input=mouse or ?debug=1 without a rebuild.
 * Unknown values fall back to the defaults (camera input, no scene).
 */
export function devOptions(search: string): DevOptions {
  const q = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const input = q.get("input");
  const scene = q.get("scene");
  return {
    input: (INPUT_MODES as readonly string[]).includes(input ?? "") ? (input as InputMode) : "camera",
    fixture: q.get("pose") === "fixture",
    scene: (SCENES as readonly string[]).includes(scene ?? "") ? (scene as Scene) : null,
    debug: q.get("debug") === "1",
  };
}

/** True when boot should not ask for the camera at all. */
export function skipsCamera(o: DevOptions): boolean {
  return o.input !== "camera" || o.fixture;
}
