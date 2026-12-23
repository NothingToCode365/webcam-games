import { Assets, Container, Graphics, Rectangle, Sprite, Text, TextStyle, type Texture } from "pixi.js";

export const HUB_ART = [
  "logo_monkey_moves",
  "card_game_jungle_dodge",
  "card_game_bouncy_hurdles",
  "card_game_pass_banana",
  "card_game_coconut_kick",
  "icon_jungle_dodge",
  "icon_bouncy_hurdles",
  "icon_pass_banana",
  "icon_coconut_kick",
  "badge_rank_rookie",
  "badge_rank_rising_star",
  "badge_rank_all_star",
  "badge_rank_legend",
  "hud_badge_p1",
  "hud_badge_p2",
  "hud_badge_p3",
  "hud_badge_p4",
  "hud_panel_leaderboard",
  "hud_panel_results",
  "hud_row_leaderboard",
  "hud_banner_promotion",
  "hud_banner_promotion",
  "hud_btn_primary",
  "hud_btn_secondary",
  "hud_pill_back",
  "hud_pill_fit_points",
  "hud_pill_sound",
  "icon_fit_points",
  "hud_banner_promotion",
] as const;

let cache: Promise<Record<string, Texture>> | null = null;

/** Load the Monkey Moves hub kit once. Aliases are prefixed so names shared with game kits never collide. */
export function loadHubArt(): Promise<Record<string, Texture>> {
  if (!cache) {
    cache = (async () => {
      const out: Record<string, Texture> = {};
      await Promise.all(
        [...new Set(HUB_ART)].map(async (n) => {
          try {
            out[n] = await Assets.load<Texture>({ alias: "hubart/" + n, src: "./assets/hub/" + n + ".png" });
          } catch {
            // leave missing; callers fall back to plain shapes
          }
        }),
      );
      return out;
    })();
  }
  return cache;
}

export const FONT_DISPLAY = "'Baloo 2', system-ui, sans-serif";
export const FONT_BODY = "'Fredoka', system-ui, sans-serif";
export const ESPRESSO = 0x2d1b10;
export const CREAM = 0xfffaf0;

export function label(str: string, size: number, fill: number = ESPRESSO, outline = false, font = FONT_DISPLAY): Text {
  const t = new Text({
    text: str,
    style: new TextStyle({
      fontFamily: font,
      fontSize: size,
      fontWeight: "800",
      fill,
      stroke: outline ? { color: ESPRESSO, width: Math.max(4, size * 0.12) } : undefined,
      align: "center",
    }),
  });
  t.anchor.set(0.5);
  return t;
}

export function sprite(tex: Texture | undefined, ax = 0.5, ay = 0.5): Sprite {
  const s = new Sprite(tex);
  s.anchor.set(ax, ay);
  return s;
}

export function tappable(c: Container, w: number, h: number, fn: () => void, centered = true): void {
  c.eventMode = "static";
  c.cursor = "pointer";
  c.hitArea = centered ? new Rectangle(-w / 2, -h / 2, w, h) : new Rectangle(0, 0, w, h);
  c.on("pointertap", fn);
}

/** Pill button using Designer's primary/secondary art. */
export function artButton(tex: Texture | undefined, text: string, primary: boolean, onTap: () => void, scale = 1): Container {
  const c = new Container();
  if (tex) {
    const s = sprite(tex, 0.5, 0.45);
    s.scale.set(scale);
    c.addChild(s);
  } else {
    c.addChild(new Graphics().roundRect(-210 * scale, -56 * scale, 420 * scale, 124 * scale, 56 * scale).fill(primary ? 0x4cbb5a : CREAM));
  }
  const t = label(text, 40 * scale, primary ? 0xffffff : ESPRESSO, primary);
  t.position.set(0, 8 * scale);
  c.addChild(t);
  tappable(c, 420 * scale, 124 * scale, onTap);
  return c;
}

/** Rounded progress bar. */
export function progressBar(w: number, h: number, fraction: number, fill = 0xffb72b): Container {
  const c = new Container();
  const f = Math.min(1, Math.max(0, fraction));
  c.addChild(new Graphics().roundRect(0, 0, w, h, h / 2).fill(0xe9dcc4).stroke({ width: 5, color: ESPRESSO }));
  if (f > 0) {
    const fw = Math.max(h, (w - 8) * f);
    c.addChild(new Graphics().roundRect(4, 4, fw, h - 8, (h - 8) / 2).fill(fill));
  }
  return c;
}
