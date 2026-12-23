import { Assets, Texture } from "pixi.js";
import manifest from "../../public-tunables/art-manifest.json" with { type: "json" };

export type AssetId = keyof typeof manifest.assets & string;

export const ART_MANIFEST = manifest;

export function assetIds(): string[] {
  return Object.keys(manifest.assets);
}

const loaded = new Map<string, Texture>();

/** Preloads every manifest PNG from public/assets (relative URL, no CDN). */
export async function loadArt(): Promise<void> {
  const entries = Object.entries(manifest.assets) as [string, { file: string }][];
  await Promise.all(
    entries.map(async ([id, a]) => {
      const file = a.file.replace(/^assets\//, "");
      const tex = (await Assets.load({ alias: id, src: "assets/" + file })) as Texture;
      loaded.set(id, tex);
    }),
  );
}

export function tex(id: string): Texture {
  const t = loaded.get(id);
  if (!t) throw new Error("Texture not loaded: " + id);
  return t;
}

/** Loads the self-hosted fonts so Pixi text uses them on first paint. */
export async function loadFonts(): Promise<void> {
  if (typeof document === "undefined" || !("fonts" in document)) return;
  try {
    await Promise.all([
      document.fonts.load('800 142px "Baloo 2"'),
      document.fonts.load('700 34px "Fredoka"'),
      document.fonts.load('800 24px "Nunito"'),
    ]);
  } catch {
    /* fall back to system fonts */
  }
}

const coplay = new Map<string, Texture>();

/**
 * Star cursor recoloured to a co-play palette colour (#FFE033 / #4ADE80).
 * Keeps the dark outline and the light centre highlight; replaces the fill hue.
 */
export function coplayStar(id: string): Texture {
  const hit = coplay.get(id);
  if (hit) return hit;
  const right = id === "hand_3_coplay_b";
  const target = right ? [0x4a, 0xde, 0x80] : [0xff, 0xe0, 0x33];
  const src = tex(right ? "fx_hand_star_right" : "fx_hand_star_left").source.resource as CanvasImageSource & { width: number; height: number };
  const canvas = document.createElement("canvas");
  canvas.width = src.width;
  canvas.height = src.height;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(src, 0, 0);
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] === 0) continue;
    const r = d[i]!;
    const g = d[i + 1]!;
    const b = d[i + 2]!;
    const lum = (r + g + b) / 3;
    if (lum < 70) continue; // outline stays dark
    // Light pixels fade toward white so the star keeps its highlight.
    const w = Math.max(0, Math.min(1, (lum - 215) / 40));
    d[i] = Math.round(target[0]! + (255 - target[0]!) * w);
    d[i + 1] = Math.round(target[1]! + (255 - target[1]!) * w);
    d[i + 2] = Math.round(target[2]! + (255 - target[2]!) * w);
  }
  ctx.putImageData(img, 0, 0);
  const t = Texture.from(canvas);
  coplay.set(id, t);
  return t;
}
