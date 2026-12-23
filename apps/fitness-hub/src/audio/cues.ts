/**
 * Standard cues every Fitness Hub screen and mini-game may emit.
 * Each cue maps to a Designer sound id. A cue whose sound is not loaded is a silent no-op,
 * so games can emit cues before their SFX kit is copied in.
 */
export type CueName =
  | "ui_confirm"
  | "ui_back"
  | "calibrated"
  | "countdown_tick"
  | "countdown_go"
  | "round_over"
  | "fit_points_tick"
  | "rank_up";

export const CUE_SOUNDS: Record<CueName, string> = {
  ui_confirm: "sfx_hub_select",
  ui_back: "sfx_hub_back",
  calibrated: "sfx_calib_lock",
  // The Designer's sfx_countdown_321 is one 2.9 s clip with beats at 0, 1 and 2 s,
  // so it plays once when "3" appears; the "2" and "1" ticks are silent.
  countdown_tick: "sfx_countdown_321",
  countdown_go: "sfx_countdown_go",
  round_over: "sfx_challenge_complete",
  fit_points_tick: "sfx_fit_points_tick",
  rank_up: "sfx_rank_up",
};

export const CUE_NAMES = Object.keys(CUE_SOUNDS) as CueName[];

export function isCueName(s: string): s is CueName {
  return (CUE_NAMES as string[]).includes(s);
}
