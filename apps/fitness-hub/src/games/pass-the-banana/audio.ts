import type { AudioDirector } from "../../audio/director.ts";
import type { SoundSpec } from "../../audio/sources.ts";
import manifest from "../../../public/audio/pass-the-banana/manifest.json" with { type: "json" };
import type { PassTheBananaEvent } from "./sim.ts";

export const RELAY_BGM = "pass-the-banana/bgm_pass_banana_loop";

interface RelayManifest {
  tracks: Record<string, { role?: string; loop?: boolean }>;
}

export function passTheBananaSoundSpecs(): SoundSpec[] {
  const m = manifest as unknown as RelayManifest;
  return Object.entries(m.tracks).map(([id, t]) => ({
    id: "pass-the-banana/" + id,
    loop: t.loop === true,
    bus: t.role === "bgm" ? "music" : "sfx",
    volume: 1,
  }));
}

/** Sound ids for a simulation event (in play order). Pure, for tests. */
export function soundsForEvent(e: PassTheBananaEvent): string[] {
  const p = "pass-the-banana/";
  switch (e.type) {
    case "leg_started":
      return e.leg === 1 ? [] : [p + "sfx_step_boost"];
    case "approaching_handoff":
      return [];
    case "handoff_ready":
      return [p + "sfx_leg_complete"];
    case "handoff_completed":
      return e.tier === "perfect" ? [p + "sfx_baton_pass", p + "sfx_step_boost"] : [p + "sfx_baton_pass"];
    case "final_stretch":
      return [p + "sfx_step_boost"];
    case "relay_finished":
      return [p + "sfx_team_finish"];
    default:
      return [];
  }
}

export class PassTheBananaAudio {
  private static loading: Promise<void> | null = null;
  private readonly audio: AudioDirector;

  constructor(audio: AudioDirector) {
    this.audio = audio;
  }

  load(): Promise<void> {
    if (!PassTheBananaAudio.loading) {
      PassTheBananaAudio.loading = this.audio.engine.load(passTheBananaSoundSpecs()).catch(() => undefined);
    }
    return PassTheBananaAudio.loading;
  }

  startMusic(): void {
    this.audio.music(RELAY_BGM);
  }

  stopMusic(): void {
    this.audio.music("bgm_hub_loop");
  }

  handle(e: PassTheBananaEvent): void {
    for (const s of soundsForEvent(e)) this.audio.cue(s);
  }
}
