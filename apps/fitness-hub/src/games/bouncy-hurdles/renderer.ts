import { Assets, Container, Graphics, Sprite, Text, TextStyle, type Texture } from "pixi.js";
import { LANE_CENTER_X, JUMP_LINE_Y, fadeInAlpha, scaleForY, sortBackToFront, yForGap } from "./projection.ts";
import type { BouncyHurdlesEvent, HurdleView } from "./sim.ts";

export const BH_ASSETS = [
  "ar_track_1p",
  "ar_jump_line_glow",
  "hurdle_floor_shadow",
  "hurdle_standard",
  "hurdle_bonus_gold",
  "hurdle_knocked",
  "fx_finish_tape",
  "cue_jump_up",
  "fx_hop_burst",
  "fx_hop_stars",
  "fx_knock_x",
  "fx_knock_dust",
  "hud_pill_back",
  "hud_pill_timer",
  "hud_pill_hurdles",
  "hud_callout_hop",
  "hud_callout_knock",
] as const;

export const HUB_ASSETS = ["hud_btn_primary", "hud_btn_secondary", "hud_panel_results", "icon_fit_points"] as const;

export async function loadBouncyHurdlesTextures(): Promise<Record<string, Texture>> {
  const out: Record<string, Texture> = {};
  await Promise.all([
    ...BH_ASSETS.map(async (n) => {
      out[n] = await Assets.load<Texture>({ alias: "bh/" + n, src: "./assets/bouncy-hurdles/" + n + ".png" });
    }),
    ...HUB_ASSETS.map(async (n) => {
      out["hub/" + n] = await Assets.load<Texture>({ alias: "hub/" + n, src: "./assets/hub/" + n + ".png" });
    }),
  ]);
  return out;
}

export const FONT_DISPLAY = "'Baloo 2', system-ui, sans-serif";
export const ESPRESSO = 0x2d1b10;

export async function loadFonts(): Promise<void> {
  if (typeof document === "undefined" || !("fonts" in document)) return;
  try {
    const faces: [string, string][] = [
      ["Baloo 2", "./fonts/Baloo2-VariableFont_wght.ttf"],
      ["Fredoka", "./fonts/Fredoka-VariableFont.ttf"],
    ];
    await Promise.all(
      faces.map(async ([family, url]) => {
        const f = new FontFace(family, "url(" + url + ")", { weight: "100 900" });
        await f.load();
        document.fonts.add(f);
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

interface HurdleSprite {
  root: Container;
  shadow: Sprite;
  body: Sprite;
  knocked: boolean;
  tumbleMs: number;
}

export interface RenderFrame {
  hurdles: readonly HurdleView[];
  /** Finish tape gap ahead of the runner, approach units. */
  finishGapUnits: number;
  jumpHeight01: number;
  airborne: boolean;
  racing: boolean;
  finished: boolean;
}

/** 1P live-camera AR renderer: track, Jump Line, hurdles, finish tape, cues and FX. */
export class BouncyHurdlesRenderer {
  readonly view = new Container();
  private readonly track = new Sprite();
  private readonly jumpLine = new Sprite();
  private readonly hurdleLayer = new Container();
  private readonly cueLayer = new Container();
  private readonly fxLayer = new Container();
  private readonly runnerMark = new Graphics();
  private readonly finishTape = new Sprite();
  private readonly views = new Map<number, HurdleSprite>();
  private cue: { sprite: Sprite; label: Text; age: number; index: number } | null = null;
  private fx: Fx[] = [];
  private wobbleMs = 0;
  private tapeBroken = false;
  private tapeBreakMs = 0;
  private readonly tex: Record<string, Texture>;

  constructor(tex: Record<string, Texture>) {
    this.tex = tex;
    this.view.label = "bouncy-hurdles-ar";
    this.track.texture = tex.ar_track_1p!;
    this.jumpLine.texture = tex.ar_jump_line_glow!;
    this.finishTape.texture = tex.fx_finish_tape!;
    this.finishTape.anchor.set(0.5, 0.94);
    this.finishTape.visible = false;
    this.view.addChild(this.track, this.jumpLine, this.hurdleLayer, this.finishTape, this.runnerMark, this.cueLayer, this.fxLayer);
  }

  private sprite(name: string): Sprite {
    const s = new Sprite(this.tex[name]!);
    s.anchor.set(0.5);
    return s;
  }

  clearRound(): void {
    for (const v of this.views.values()) v.root.destroy({ children: true });
    this.views.clear();
    for (const f of this.fx) f.view.destroy({ children: true });
    this.fx = [];
    this.hideCue();
    this.tapeBroken = false;
    this.finishTape.visible = false;
    this.wobbleMs = 0;
  }

  private hideCue(): void {
    if (this.cue) {
      this.cue.sprite.destroy();
      this.cue.label.destroy();
      this.cue = null;
    }
  }

  handle(e: BouncyHurdlesEvent): void {
    switch (e.type) {
      case "hurdle_approaching": {
        this.hideCue();
        const s = this.sprite("cue_jump_up");
        s.position.set(1560, 520);
        const label = displayText("JUMP!", 44, 0xffffff);
        label.anchor.set(0.5);
        label.position.set(1560, 690);
        this.cueLayer.addChild(s, label);
        this.cue = { sprite: s, label, age: 0, index: e.hurdle.index };
        break;
      }
      case "jump_started":
        break;
      case "hurdle_cleared": {
        if (this.cue && this.cue.index === e.hurdle.index) this.hideCue();
        const c = new Container();
        const burst = this.sprite("fx_hop_burst");
        const stars = this.sprite("fx_hop_stars");
        stars.position.set(0, -60);
        c.addChild(burst, stars);
        c.position.set(LANE_CENTER_X, JUMP_LINE_Y - 60);
        this.fxLayer.addChild(c);
        this.fx.push({
          view: c,
          age: 0,
          life: 750,
          update: (p) => {
            const k = Math.min(1, p / 0.33);
            burst.scale.set(0.45 + 0.6 * k);
            stars.y = -60 - 90 * p;
            c.alpha = p > 0.7 ? 1 - (p - 0.7) / 0.3 : 1;
          },
        });
        const gold = e.hurdle.kind === "gold";
        const label = gold || e.streak >= 3 ? "SUPER JUMP!" : e.perfect ? "PERFECT HOP!" : "NICE HOP!";
        this.fx.push(this.callout("hud_callout_hop", label, LANE_CENTER_X - 330, 330));
        break;
      }
      case "hurdle_stumbled": {
        if (this.cue && this.cue.index === e.hurdle.index) this.hideCue();
        const v = this.views.get(e.hurdle.index);
        if (v) {
          v.knocked = true;
          v.tumbleMs = 0;
          v.body.texture = this.tex.hurdle_knocked!;
          v.body.anchor.set(0.5, 0.85);
        }
        this.wobbleMs = 600;
        const c = new Container();
        const dust = this.sprite("fx_knock_dust");
        dust.anchor.set(0.5, 0.7);
        const x = this.sprite("fx_knock_x");
        x.position.set(0, -90);
        c.addChild(dust, x);
        c.position.set(LANE_CENTER_X, JUMP_LINE_Y + 10);
        this.fxLayer.addChild(c);
        this.fx.push({
          view: c,
          age: 0,
          life: 900,
          update: (p) => {
            dust.scale.set(0.5 + 0.5 * Math.min(1, p / 0.4));
            x.scale.set(Math.min(1, p * 4));
            c.alpha = p > 0.7 ? 1 - (p - 0.7) / 0.3 : 1;
          },
        });
        this.fx.push(this.callout("hud_callout_knock", "WHOOPS!", LANE_CENTER_X - 330, 330));
        break;
      }
      case "race_finished": {
        this.tapeBroken = true;
        this.tapeBreakMs = 0;
        this.hideCue();
        const c = new Container();
        const stars = this.sprite("fx_hop_stars");
        c.addChild(stars);
        c.position.set(LANE_CENTER_X, 560);
        this.fxLayer.addChild(c);
        this.fx.push({
          view: c,
          age: 0,
          life: 1600,
          update: (p) => {
            c.scale.set(0.6 + 0.8 * Math.min(1, p / 0.3));
            c.alpha = p > 0.75 ? 1 - (p - 0.75) / 0.25 : 1;
          },
        });
        this.fx.push(this.callout("hud_callout_hop", "FINISH!", LANE_CENTER_X + 330, 330));
        break;
      }
      default:
        break;
    }
  }

  private callout(bg: string, label: string, x: number, y: number): Fx {
    const c = new Container();
    const s = this.sprite(bg);
    const t = displayText(label, 50, 0xffffff);
    t.anchor.set(0.5);
    c.addChild(s, t);
    c.position.set(x, y);
    this.fxLayer.addChild(c);
    return {
      view: c,
      age: 0,
      life: 1000,
      update: (p) => {
        const k = Math.min(1, p / 0.25);
        c.scale.set(0.6 + 0.4 * k + Math.sin(k * Math.PI) * 0.08);
        c.y = y - 40 * Math.max(0, (p - 0.3) / 0.7);
        c.alpha = p > 0.65 ? 1 - (p - 0.65) / 0.35 : 1;
      },
    };
  }

  update(dtMs: number, f: RenderFrame): void {
    const items: { baselineY: number; view: Container }[] = [];
    const seen = new Set<number>();
    for (const h of f.hurdles) {
      const y = yForGap(h.gapUnits);
      if (y < 600 || y > 1180) continue;
      seen.add(h.index);
      let v = this.views.get(h.index);
      if (!v) {
        const root = new Container();
        const shadow = new Sprite(this.tex.hurdle_floor_shadow!);
        shadow.anchor.set(0.5);
        const body = new Sprite(this.tex[h.kind === "gold" ? "hurdle_bonus_gold" : "hurdle_standard"]!);
        body.anchor.set(0.5, 0.94);
        root.addChild(shadow, body);
        this.hurdleLayer.addChild(root);
        v = { root, shadow, body, knocked: false, tumbleMs: 0 };
        this.views.set(h.index, v);
      }
      const scale = scaleForY(y) * 0.88;
      v.root.position.set(LANE_CENTER_X, y);
      v.root.scale.set(scale);
      v.root.alpha = fadeInAlpha(y) * (h.outcome === "cleared" && h.gapUnits < -0.35 ? Math.max(0, 1 + (h.gapUnits + 0.35) * 3) : 1);
      if (v.knocked) {
        v.tumbleMs += dtMs;
        v.body.rotation = Math.min(1, v.tumbleMs / 250) * 0.0;
      }
      items.push({ baselineY: y, view: v.root });
    }
    for (const [i, v] of this.views) {
      if (!seen.has(i)) {
        v.root.destroy({ children: true });
        this.views.delete(i);
      }
    }

    // Finish tape
    const fy = yForGap(f.finishGapUnits);
    if (f.racing && fy > 600 && fy < 1200) {
      this.finishTape.visible = true;
      this.finishTape.position.set(LANE_CENTER_X, fy);
      this.finishTape.scale.set(scaleForY(fy) * 0.88);
      this.finishTape.alpha = fadeInAlpha(fy);
    } else if (!this.tapeBroken) {
      this.finishTape.visible = false;
    }
    if (this.tapeBroken) {
      this.tapeBreakMs += dtMs;
      const k = Math.min(1, this.tapeBreakMs / 500);
      this.finishTape.visible = true;
      this.finishTape.position.set(LANE_CENTER_X, JUMP_LINE_Y + 40);
      this.finishTape.scale.set(0.88 * (1 + 0.1 * k), 0.88 * (1 - 0.6 * k));
      this.finishTape.alpha = 1 - k * 0.8;
    }

    // back-to-front ordering
    const ordered = sortBackToFront(items);
    ordered.forEach((it, i) => this.hurdleLayer.setChildIndex(it.view, i));

    // Jump arc indicator: ring at the Jump Line that lifts with the jump.
    const g = this.runnerMark;
    g.clear();
    if (f.racing) {
      const lift = f.jumpHeight01 * 150;
      g.ellipse(LANE_CENTER_X, JUMP_LINE_Y + 70 - lift, 120 - f.jumpHeight01 * 20, 26).fill({ color: 0xfff6e3, alpha: f.airborne ? 0.55 : 0.3 });
      if (f.airborne) g.ellipse(LANE_CENTER_X, JUMP_LINE_Y + 70, 130, 28).stroke({ color: 0xffd64a, width: 6, alpha: 0.6 });
    }
    if (this.wobbleMs > 0) {
      this.wobbleMs = Math.max(0, this.wobbleMs - dtMs);
      this.view.x = Math.sin(this.wobbleMs / 30) * 10 * (this.wobbleMs / 600);
    } else {
      this.view.x = 0;
    }

    if (this.cue) {
      this.cue.age += dtMs;
      const bob = Math.sin(this.cue.age / 120) * 12;
      this.cue.sprite.y = 520 + bob;
      this.cue.label.y = 690 + bob;
    }

    for (const fx of this.fx) {
      fx.age += dtMs;
      fx.update(Math.min(1, fx.age / fx.life));
    }
    const dead = this.fx.filter((fx) => fx.age >= fx.life);
    for (const fx of dead) fx.view.destroy({ children: true });
    this.fx = this.fx.filter((fx) => fx.age < fx.life);
  }

  destroy(): void {
    this.view.destroy({ children: true });
  }
}
