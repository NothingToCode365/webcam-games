/** Opus first; AAC only where Opus cannot be decoded. Loops use Opus when possible (no AAC padding gap). */
export function pickSource(id: string, _loop: boolean, opusSupported: boolean): string {
  return `audio/${id}.${opusSupported ? "ogg" : "m4a"}`;
}

export function detectOpus(): boolean {
  if (typeof Audio === "undefined") return true;
  const a = new Audio();
  return a.canPlayType('audio/ogg; codecs="opus"') !== "";
}

export type Bus = "music" | "sfx" | "ambience";

/** One entry of a sound kit manifest (Designer's audio/manifest.json "sounds"). */
export interface SoundSpec {
  id: string;
  loop: boolean;
  bus: Bus;
  volume: number;
}

interface ManifestLike {
  sounds?: Record<string, { loop?: boolean; kind?: string; bus?: string; default_volume?: number }>;
}

/**
 * Normalises a kit manifest into SoundSpecs. Bus comes from an explicit
 * "bus", else "music" for kind "bgm", else "sfx".
 */
export function readManifest(manifest: ManifestLike): SoundSpec[] {
  return Object.entries(manifest.sounds ?? {}).map(([id, s]) => {
    const bus: Bus =
      s.bus === "music" || s.bus === "sfx" || s.bus === "ambience" ? s.bus : s.kind === "bgm" ? "music" : "sfx";
    return { id, loop: s.loop === true, bus, volume: s.default_volume ?? 1 };
  });
}
