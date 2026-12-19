import type { AudioDirector } from "../../audio/director.ts";
import { readManifest, type SoundSpec } from "../../audio/sources.ts";
import manifest from "../../../public/audio/jungle-dodge/manifest.json" with { type: "json" };
import type { JungleDodgeEvent } from "./sim.ts";

export const JUNGLE_BGM = "jungle-dodge/bgm_jungle_dodge_loop";

/**
 * Kit manifest with ids prefixed by the folder, because the engine resolves
 * "audio/<id>.ogg". Relative paths only; no CDN.
 */
export function jungleDodgeSoundSpecs(): SoundSpec[] {
  return readManifest(manifest).map((s) => ({ ...s, id: "jungle-dodge/" + s.id }));
}

export type TelegraphCue = "cue_duck_down" | "cue_step_left" | "cue_step_right";

/** Sound id (or null) for a simulation event. Pure, for tests. */
export function soundForEvent(e: JungleDodgeEvent): string | null {
  switch (e.type) {
    case "telegraph":
      return "jungle-dodge/sfx_warning_cue";
    case "obstacle_cleared":
      return e.action === "duck" ? "jungle-dodge/sfx_duck_clean" : "jungle-dodge/sfx_dodge_clean";
    case "obstacle_hit":
      return "jungle-dodge/sfx_bonk_hit";
    case "streak_milestone":
      return "jungle-dodge/sfx_streak_up";
    default:
      return null;
  }
}

/** Loads the kit once and routes simulation events to the shared AudioDirector (mute/duck respected). */
export class JungleDodgeAudio {
  private static loading: Promise<void> | null = null;
  private readonly audio: AudioDirector;

  constructor(audio: AudioDirector) {
    this.audio = audio;
  }

  load(): Promise<void> {
    if (!JungleDodgeAudio.loading) {
      JungleDodgeAudio.loading = this.audio.engine.load(jungleDodgeSoundSpecs()).catch(() => undefined);
    }
    return JungleDodgeAudio.loading;
  }

  startMusic(): void {
    this.audio.music(JUNGLE_BGM);
  }

  stopMusic(): void {
    this.audio.music("bgm_hub_loop");
  }

  handle(e: JungleDodgeEvent): void {
    if (e.type === "obstacle_cleared" || e.type === "obstacle_hit") this.audio.cue("jungle-dodge/sfx_gate_whoosh", { volume: 0.6 });
    const s = soundForEvent(e);
    if (s) this.audio.cue(s);
    if (e.type === "obstacle_hit") this.audio.timedDuck(-4, 500);
  }
}
