import { Assets, Container, Graphics, Sprite, Text, TextStyle, type Texture } from "pixi.js";
import type { DodgeState } from "../../tracking/dodge.ts";
import type { LaneIndex } from "../../tracking/lanes.ts";
import {
  ACTION_Y,
  ART_SCALE,
  FAR_Y,
  anchorNearX,
  depthAtY,
  fadeInAlpha,
  laneCenterX,
  projectX,
  sortBackToFront,
} from "./projection.ts";
import type { ActiveObstacle, JungleDodgeEvent } from "./sim.ts";

export const JD_ASSETS = [
  "ar_track_floor_3lane",
  "ar_action_line_glow",
  "obs_crouch_gate",
  "obs_low_barrier_1lane",
  "obs_low_barrier_2lane",
  "obs_split_gate_left_open",
  "obs_split_gate_right_open",
  "cue_duck_down",
  "cue_step_left",
  "cue_step_right",
  "fx_pass_burst",
  "fx_pass_check",
  "fx_hit_bonk_x",
  "fx_hit_leaf_puff",
  "fx_streak_flame",
  "hud_pill_back",
  "hud_pill_timer",
  "hud_pill_dodges",
  "hud_pill_streak",
  "hud_callout_clean",
  "hud_callout_bonk",
] as const;
export type JdAsset = (typeof JD_ASSETS)[number];

export const HUB_ASSETS = ["hud_btn_primary", "hud_btn_secondary", "hud_panel_results", "icon_fit_points"] as const;

export async function loadJungleDodgeTextures(): Promise<Record<string, Texture>> {
  const out: Record<string, Texture> = {};
  await Promise.all([
    ...JD_ASSETS.map(async (n) => {
      // Alias per folder: Pixi caches by URL, and the hub kit reuses names like hud_pill_back.
      out[n] = await Assets.load<Texture>({ alias: "jd/" + n, src: "./assets/jungle-dodge/" + n + ".png" });
    }),
    ...HUB_ASSETS.map(async (n) => {
      out["hub/" + n] = await Assets.load<Texture>({ alias: "hub/" + n, src: "./assets/hub/" + n + ".png" });
    }),
  ]);
  return out;
}

export const FONT_DISPLAY = "'Baloo 2', system-ui, sans-serif";
export const ESPRESSO = 0x2d1b10;
export const P1_CORAL = 0xff6f61;

export async function loadFonts(): Promise<void> {
  if (typeof document === "undefined" || !("fonts" in document)) return;
  try {
    const faces: [string, string, string][] = [
      ["Baloo 2", "./fonts/Baloo2-VariableFont_wght.ttf", "800"],
      ["Fredoka", "./fonts/Fredoka-VariableFont.ttf", "600"],
    ];
    await Promise.all(
      faces.map(async ([family, url, weight]) => {
        const f = new FontFace(family, "url(" + url + ")", { weight: "100 900" });
        await f.load();
        document.fonts.add(f);
        void weight;
      }),
    );
  } catch {
    // Fall back to system fonts.
  }
}

export function displayText(str: string, size: number, fill: number, outline = true): Text {
  return new Text({
    text: str,
    style: new TextStyle({
      fontFamily: FONT_DISPLAY,
      fontSize: size,
      fontWeight: "800",
      fill,
      stroke: outline ? { color: ESPRESSO, width: Math.max(4, size * 0.1) } : undefined,
      align: "center",
    }),
  });
}

interface Fx {
  view: Container;
  age: number;
  life: number;
  update(p: number): void;
}

interface ObstacleView {
  sprite: Sprite;
  wobbleMs: number;
}

/** AR layer renderer: track, Action Line, player lane marker, obstacles, cues, FX. */
export class JungleDodgeRenderer {
  readonly view = new Container();
  private readonly track = new Sprite();
  private readonly laneHighlight = new Graphics();
  private readonly actionLine = new Sprite();
  private readonly ring = new Graphics();
  private readonly crouchBadge = new Sprite();
  private readonly obstacleLayer = new Container();
  private readonly cueLayer = new Container();
  private readonly fxLayer = new Container();
  private readonly views = new Map<number, ObstacleView>();
  private readonly cues = new Map<number, { sprite: Sprite; age: number; baseScale: number }>();
  private fx: Fx[] = [];
  private actionPulseMs = 0;
  private readonly tex: Record<string, Texture>;

  constructor(tex: Record<string, Texture>) {
    this.tex = tex;
    this.view.label = "jungle-dodge-ar";
    this.track.texture = tex.ar_track_floor_3lane!;
    this.actionLine.texture = tex.ar_action_line_glow!;
    this.crouchBadge.texture = tex.cue_duck_down!;
    this.crouchBadge.anchor.set(0.5);
    this.crouchBadge.scale.set(0.42);
    this.crouchBadge.visible = false;
    this.obstacleLayer.sortableChildren = false;
    this.view.addChild(this.track, this.laneHighlight, this.actionLine, this.ring, this.obstacleLayer, this.crouchBadge, this.cueLayer, this.fxLayer);
  }

  private sprite(name: string): Sprite {
    const s = new Sprite(this.tex[name]!);
    s.anchor.set(0.5);
    return s;
  }

  handle(e: JungleDodgeEvent, player: DodgeState): void {
    const px = laneCenterX(player.lane, 1000);
    switch (e.type) {
      case "telegraph": {
        const s = this.sprite(e.cue);
        // Place on the side the cue points to, beside the track, just above the Action Line.
        const side = e.cue === "cue_step_left" ? 0 : e.cue === "cue_step_right" ? 2 : player.lane;
        s.position.set(e.cue === "cue_duck_down" ? 960 : laneCenterX(side, 800), e.cue === "cue_duck_down" ? 690 : 800);
        this.cueLayer.addChild(s);
        this.cues.set(e.obstacle.id, { sprite: s, age: 0, baseScale: 1 });
        break;
      }
      case "obstacle_cleared": {
        this.actionPulseMs = 250;
        const burst = this.sprite("fx_pass_burst");
        const check = this.sprite("fx_pass_check");
        const c = new Container();
        c.position.set(Math.min(1560, Math.max(360, px + (px < 960 ? 330 : -330))), 560);
        c.addChild(burst, check);
        this.fxLayer.addChild(c);
        this.fx.push({
          view: c,
          age: 0,
          life: 700,
          update: (p) => {
            const k = Math.min(1, p / 0.5);
            burst.scale.set(0.4 + 0.75 * k);
            check.scale.set(Math.min(1, p / 0.35) * (p < 0.35 ? 1.15 : 1));
            c.alpha = p > 0.7 ? 1 - (p - 0.7) / 0.3 : 1;
          },
        });
        const callout = this.callout("hud_callout_clean", "+" + e.points + " CLEAN!", c.x, 760);
        this.fx.push(callout);
        break;
      }
      case "obstacle_hit": {
        const puff = this.sprite("fx_hit_leaf_puff");
        const x = this.sprite("fx_hit_bonk_x");
        const c = new Container();
        c.position.set(px, 800); // centred over the player's lane on the Action Line
        c.addChild(puff, x);
        this.fxLayer.addChild(c);
        this.fx.push({
          view: c,
          age: 0,
          life: 800,
          update: (p) => {
            puff.scale.set(0.5 + 0.7 * Math.min(1, p / 0.75));
            puff.alpha = p > 0.6 ? 1 - (p - 0.6) / 0.4 : 1;
            const q = Math.max(0, (p * 800 - 40) / 760);
            x.scale.set(Math.min(1, q * 3));
            x.rotation = (Math.sin(q * Math.PI * 6) * 8 * Math.PI) / 180 * (1 - q);
            x.alpha = p > 0.75 ? 1 - (p - 0.75) / 0.25 : 1;
          },
        });
        this.fx.push(this.callout("hud_callout_bonk", "BONK!", c.x, c.y - 190));
        const v = this.views.get(e.obstacle.id);
        if (v) v.wobbleMs = 800;
        break;
      }
      default:
        break;
    }
    const cue = e.type !== "telegraph" && "obstacle" in e ? this.cues.get(e.obstacle.id) : undefined;
    if (cue && "obstacle" in e) {
      cue.sprite.destroy();
      this.cues.delete(e.obstacle.id);
    }
  }

  private callout(bg: string, label: string, x: number, y: number): Fx {
    const c = new Container();
    const s = this.sprite(bg);
    const t = displayText(label, 52, 0xffffff);
    t.anchor.set(0.5);
    c.addChild(s, t);
    c.position.set(Math.min(1600, Math.max(320, x)), y);
    this.fxLayer.addChild(c);
    return {
      view: c,
      age: 0,
      life: 900,
      update: (p) => {
        const k = Math.min(1, p / 0.25);
        c.scale.set(0.6 + 0.4 * k + Math.sin(k * Math.PI) * 0.08);
        c.y = y - 40 * Math.max(0, (p - 0.3) / 0.7);
        c.alpha = p > 0.65 ? 1 - (p - 0.65) / 0.35 : 1;
      },
    };
  }

  update(dtMs: number, obstacles: readonly ActiveObstacle[], player: DodgeState, showPlayer: boolean): void {
    // Player lane highlight + footprint ring.
    const g = this.laneHighlight;
    g.clear();
    if (showPlayer && player.tracked) {
      const lane = player.lane as LaneIndex;
      const edges = [150, 690, 1230, 1770];
      const l0 = edges[lane]!;
      const l1 = edges[lane + 1]!;
      const pts: number[] = [];
      for (const y of [FAR_Y, 1080]) {
        pts.push(projectX(l0, y), y);
      }
      pts.push(projectX(l1, 1080), 1080, projectX(l1, FAR_Y), FAR_Y);
      g.poly(pts).fill({ color: player.crouching ? 0xffc93c : P1_CORAL, alpha: 0.18 });
    }
    const ringX = showPlayer ? 960 + player.normalizedX * 405 * (depthAtY(1005) / depthAtY(ACTION_Y)) : 960;
    this.ring.clear();
    this.ring.visible = showPlayer;
    if (showPlayer) {
      this.ring.ellipse(ringX, 1005, 150, 34).fill({ color: 0x18120e, alpha: 0.35 });
      this.ring.ellipse(ringX, 1005, 150, 34).stroke({ color: player.tracked ? P1_CORAL : 0xbfb3a6, width: 9, alpha: 0.9 });
      if (player.crouching) this.ring.ellipse(ringX, 1005, 120, 24).stroke({ color: 0xffc93c, width: 6, alpha: 0.9 });
    }
    this.crouchBadge.visible = showPlayer && player.crouching;
    this.crouchBadge.position.set(ringX, 905);

    // Action Line pulse
    if (this.actionPulseMs > 0) {
      this.actionPulseMs = Math.max(0, this.actionPulseMs - dtMs);
      const p = this.actionPulseMs / 250;
      this.actionLine.alpha = 1;
      this.actionLine.tint = p > 0 ? 0xffffff : 0xffffff;
      this.actionLine.scale.set(1);
      this.actionLine.alpha = 0.75 + 0.25 * p + 0.35 * p;
      if (this.actionLine.alpha > 1) this.actionLine.alpha = 1;
    } else {
      this.actionLine.alpha = 1;
    }

    // Obstacles
    const alive = new Set<number>();
    for (const o of sortBackToFront(obstacles)) {
      alive.add(o.id);
      let v = this.views.get(o.id);
      if (!v) {
        const s = new Sprite(this.tex["obs_" + o.kind]!);
        s.anchor.set(0.5, 1);
        this.obstacleLayer.addChild(s);
        v = { sprite: s, wobbleMs: 0 };
        this.views.set(o.id, v);
      }
      const y = Math.max(FAR_Y, o.baselineY);
      const d = depthAtY(y);
      const sc = d * ART_SCALE[o.kind];
      v.sprite.scale.set(sc);
      v.sprite.position.set(projectX(anchorNearX(o.kind, o.blockedLanes), y), y);
      v.sprite.alpha = fadeInAlpha(y) * (o.baselineY > 1040 ? Math.max(0, 1 - (o.baselineY - 1040) / 60) : 1);
      if (v.wobbleMs > 0) {
        v.wobbleMs = Math.max(0, v.wobbleMs - dtMs);
        const k = v.wobbleMs / 800;
        v.sprite.rotation = Math.sin((1 - k) * Math.PI * 6) * 0.1 * k;
        v.sprite.scale.set(sc * (1 + 0.06 * Math.sin((1 - k) * Math.PI * 4) * k), sc * (1 - 0.06 * Math.sin((1 - k) * Math.PI * 4) * k));
      } else {
        v.sprite.rotation = 0;
      }
      // back-to-front order
      this.obstacleLayer.addChild(v.sprite);
    }
    for (const [id, v] of this.views) {
      if (!alive.has(id)) {
        v.sprite.destroy();
        this.views.delete(id);
      }
    }

    // Cues pulse
    for (const c of this.cues.values()) {
      c.age += dtMs;
      c.sprite.scale.set(1 + 0.08 * Math.sin(c.age / 140));
      c.sprite.alpha = Math.min(1, c.age / 150);
    }

    // FX
    for (const f of this.fx) {
      f.age += dtMs;
      f.update(Math.min(1, f.age / f.life));
    }
    const done = this.fx.filter((f) => f.age >= f.life);
    for (const f of done) f.view.destroy({ children: true });
    this.fx = this.fx.filter((f) => f.age < f.life);
  }

  clearRound(): void {
    for (const v of this.views.values()) v.sprite.destroy();
    this.views.clear();
    for (const c of this.cues.values()) c.sprite.destroy();
    this.cues.clear();
    for (const f of this.fx) f.view.destroy({ children: true });
    this.fx = [];
  }

  destroy(): void {
    this.view.destroy({ children: true });
  }
}
