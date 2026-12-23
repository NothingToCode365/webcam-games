import { Texture } from "pixi.js";

export const ART = "/art/sled";

export const ASSET_NAMES = [
  "bg_sky", "bg_far", "tile_ice", "tile_snow",
  "player_center", "player_lean_left", "player_lean_right",
  "obs_pine", "obs_lamp_post", "obs_snowplow", "obs_ice_wall", "ramp_jump",
  "scenery_ice_tower", "scenery_cabin", "pickup_coin", "pickup_gem",
  "fx_snow_puff", "fx_sparkle", "fx_speedline",
  "hud_plate", "hud_icon_coin", "hud_icon_gem", "hud_icon_distance", "hud_btn_pause",
  "hud_tilt_dial", "hud_tilt_marker", "hud_tilt_armbar", "hud_chevron", "hud_cam_frame",
  "hud_pose_arms_out", "title_wordmark",
  "hud_heart_full", "hud_heart_empty", "hud_heart_crack", "pickup_heart", "decal_speed_pad",
  "decal_speed_pad_shimmer", "fx_boost_burst", "fx_boost_burst_clean", "fx_pad_hit",
  "hud_ribbon_new_best", "fx_slipstream_a", "fx_slipstream_b", "fx_slipstream_c", "fx_speed_vignette",
] as const;

export type AssetName = (typeof ASSET_NAMES)[number];
export type Textures = Record<AssetName, Texture>;

function loadTexture(url: string): Promise<Texture> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(Texture.from(img));
    img.onerror = () => reject(new Error(`Could not load ${url}`));
    img.src = url;
  });
}

export async function loadArt(): Promise<Textures> {
  const entries = await Promise.all(
    ASSET_NAMES.map(async (name) => [name, await loadTexture(`${ART}/${name}.png`)] as const),
  );
  return Object.fromEntries(entries) as Textures;
}

/** Style guide: wait for the self-hosted fonts before creating Text. */
export async function loadFonts(): Promise<void> {
  const fonts = document.fonts;
  await Promise.all([
    fonts.load('64px "Lilita One"'),
    fonts.load('700 50px "Fredoka"'),
    fonts.load('600 30px "Fredoka"'),
    fonts.load('40px "Luckiest Guy"'),
  ]);
}
