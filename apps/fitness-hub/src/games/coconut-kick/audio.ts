import type { AudioDirector } from "../../audio/director.ts";
import type { SoundSpec } from "../../audio/sources.ts";
import manifest from "../../../public/audio/coconut-kick/manifest.json" with { type: "json" };
import type { CoconutKickEvent } from "./sim.ts";

export const KICK_BGM = "coconut-kick/bgm_coconut_kick_loop";

interface KickManifest {
  tracks: Record<string, { type?: string; loop?: boolean }>;
}

export function coconutKickSoundSpecs(): SoundSpec[] {
  const m = manifest as unknown as KickManifest;
  return Object.entries(m.tracks).map(([id, t]) => ({
    id: "coconut-kick/" + id,
    loop: t.loop === true,
    bus: t.type === "bgm" ? "music" : "sfx",
    volume: 1,
  }));
}

/** Sound ids for a simulation event (in play order). Pure, for tests. */
export function soundsForEvent(e: CoconutKickEvent): string[] {
  const p = "coconut-kick/";
  switch (e.type) {
    case "kick_launched":
      return [p + "sfx_kick_thump"];
    case "target_hit":
      if (e.targetType === "gold_bonus") return [p + "sfx_bonus_50_fanfare"];
      return [p + (e.targetType === "moving" || e.isGolden ? "sfx_target_pop_10" : "sfx_target_pop_5")];
    case "kick_miss":
      return [p + "sfx_ball_bounce"];
    case "streak_milestone":
      return [p + "sfx_combo_cheer"];
    case "finale_started":
      return [p + "sfx_combo_cheer"];
    case "round_over":
      return ["sfx_challenge_complete"];
    default:
      return [];
  }
}

export class CoconutKickAudio {
  private static loading: Promise<void> | null = null;
  private readonly audio: AudioDirector;

  constructor(audio: AudioDirector) {
    this.audio = audio;
  }

  load(): Promise<void> {
    if (!CoconutKickAudio.loading) {
      CoconutKickAudio.loading = this.audio.engine.load(coconutKickSoundSpecs()).catch(() => undefined);
    }
    return CoconutKickAudio.loading;
  }

  startMusic(): void {
    this.audio.music(KICK_BGM);
  }

  stopMusic(): void {
    this.audio.music("bgm_hub_loop");
  }

  handle(e: CoconutKickEvent): void {
    for (const s of soundsForEvent(e)) this.audio.cue(s);
  }
}
