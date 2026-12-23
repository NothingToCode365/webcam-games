import type { AudioDirector } from "../../audio/director.ts";
import type { SoundSpec } from "../../audio/sources.ts";
import manifest from "../../../public/audio/bouncy-hurdles/manifest.json" with { type: "json" };
import type { BouncyHurdlesEvent } from "./sim.ts";

export const HURDLES_BGM = "bouncy-hurdles/bgm_bouncy_hurdles_loop";

interface BhManifest {
  tracks: Record<string, { type?: string; loop?: boolean }>;
}

/** Kit manifest ("tracks") with ids prefixed by the folder, because the engine resolves "audio/<id>.ogg". */
export function bouncyHurdlesSoundSpecs(): SoundSpec[] {
  const m = manifest as unknown as BhManifest;
  return Object.entries(m.tracks).map(([id, t]) => ({
    id: "bouncy-hurdles/" + id,
    loop: t.loop === true,
    bus: t.type === "bgm" ? "music" : "sfx",
    volume: 1,
  }));
}

/** Sound id (or null) for a simulation event. Pure, for tests. */
export function soundForEvent(e: BouncyHurdlesEvent): string | null {
  switch (e.type) {
    case "hurdle_approaching":
      return "bouncy-hurdles/sfx_jump_cue";
    case "jump_started":
      return "bouncy-hurdles/sfx_jump_boing";
    case "hurdle_cleared":
      return e.hurdle.kind === "gold" ? "bouncy-hurdles/sfx_gold_hurdle_clear" : "bouncy-hurdles/sfx_hurdle_clear";
    case "hurdle_stumbled":
      return "bouncy-hurdles/sfx_hurdle_knock";
    case "race_finished":
      return "bouncy-hurdles/sfx_finish_fanfare";
    default:
      return null;
  }
}

export class BouncyHurdlesAudio {
  private static loading: Promise<void> | null = null;
  private readonly audio: AudioDirector;

  constructor(audio: AudioDirector) {
    this.audio = audio;
  }

  load(): Promise<void> {
    if (!BouncyHurdlesAudio.loading) {
      BouncyHurdlesAudio.loading = this.audio.engine.load(bouncyHurdlesSoundSpecs()).catch(() => undefined);
    }
    return BouncyHurdlesAudio.loading;
  }

  startMusic(): void {
    this.audio.music(HURDLES_BGM);
  }

  stopMusic(): void {
    this.audio.music("bgm_hub_loop");
  }

  handle(e: BouncyHurdlesEvent): void {
    const s = soundForEvent(e);
    if (s) this.audio.cue(s);
  }
}
