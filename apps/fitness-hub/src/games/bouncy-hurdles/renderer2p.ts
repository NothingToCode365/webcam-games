import { Assets, Container, Graphics, Sprite, type Texture } from "pixi.js";
import { JUMP_LINE_Y, fadeInAlpha, scaleForY, sortBackToFront, yForGap } from "./projection.ts";
import { displayText } from "./renderer.ts";
import type { BouncyHurdlesEvent, HurdleView } from "./sim.ts";
import type { PlayerTag } from "./sim2p.ts";

export const BH_2P_ASSETS = ["ar_track_2p", "hud_lane_p1", "hud_lane_p2"] as const;

export async function loadBouncyHurdles2PTextures(): Promise<Record<string, Texture>> {
  const out: Record<string, Texture> = {};
  await Promise.all(
    BH_2P_ASSETS.map(async (n) => {
      out[n] = await Assets.load<Texture>({ alias: "bh/" + n, src: "./assets/bouncy-hurdles/" + n + ".png" });
    }),
  );
  return out;
}

/** Designer's 2P lane centres at the Jump Line. */
export const LANE_CX: Record<PlayerTag, number> = { p1: 637.5, p2: 1282.5 };
const ART_SCALE_2P = 0.78;

interface Fx {
  view: Container;
  age: number;
  life: number;
  update(p: number): void;
}

interface HurdleSprite {
  root: Container;
  body: Sprite;
  knocked: boolean;
}

export interface LaneFrame {
  hurdles: readonly HurdleView[];
  finishGapUnits: number;
  jumpHeight01: number;
  airborne: boolean;
}

export interface Frame2P {
  p1: LaneFrame;
  p2: LaneFrame;
  racing: boolean;
}

class Lane {
  readonly tag: PlayerTag;
  readonly cx: number;
  readonly hurdleLayer = new Container();
  readonly cueLayer = new Container();
  readonly fxLayer = new Container();
  readonly finishTape = new Sprite();
  readonly mark = new Graphics();
  readonly views = new Map<number, HurdleSprite>();
  cue: { sprite: Sprite; label: ReturnType<typeof displayText>; age: number; index: number } | null = null;
  fx: Fx[] = [];
  tapeBroken = false;
  tapeBreakMs = 0;
  wobbleMs = 0;
  readonly root = new Container();
  private readonly tex: Record<string, Texture>;

  constructor(tag: PlayerTag, tex: Record<string, Texture>) {
    this.tag = tag;
    this.cx = LANE_CX[tag];
    this.tex = tex;
    this.finishTape.texture = tex.fx_finish_tape!;
    this.finishTape.anchor.set(0.5, 0.94);
    this.finishTape.visible = false;
    this.root.addChild(this.hurdleLayer, this.finishTape, this.mark, this.cueLayer, this.fxLayer);
  }

  sprite(name: string): Sprite {
    const s = new Sprite(this.tex[name]!);
    s.anchor.set(0.5);
    return s;
  }

  texture(name: string): Texture {
    return this.tex[name]!;
  }

  clear(): void {
    for (const v of this.views.values()) v.root.destroy({ children: true });
    this.views.clear();
    for (const f of this.fx) f.view.destroy({ children: true });
    this.fx = [];
    this.hideCue();
    this.tapeBroken = false;
    this.finishTape.visible = false;
    this.wobbleMs = 0;
    this.root.x = 0;
  }

  hideCue(): void {
    if (this.cue) {
      this.cue.sprite.destroy();
      this.cue.label.destroy();
      this.cue = null;
    }
  }

  callout(bg: string, label: string, y: number): void {
    const c = new Container();
    const s = this.sprite(bg);
    const t = displayText(label, 44, 0xffffff);
    t.anchor.set(0.5);
    c.addChild(s, t);
    c.scale.set(0.85);
    const x = this.tag === "p1" ? this.cx - 120 : this.cx + 120;
    c.position.set(x, y);
    this.fxLayer.addChild(c);
    this.fx.push({
      view: c,
      age: 0,
      life: 1000,
      update: (p) => {
        const k = Math.min(1, p / 0.25);
        c.scale.set(0.85 * (0.6 + 0.4 * k));
        c.y = y - 40 * Math.max(0, (p - 0.3) / 0.7);
        c.alpha = p > 0.65 ? 1 - (p - 0.65) / 0.35 : 1;
      },
    });
  }
}

/** 2P split-lane AR renderer: shared 2P track sprite plus independent per-lane hurdles, cues and FX. */
export class BouncyHurdles2PRenderer {
  readonly view = new Container();
  private readonly track = new Sprite();
  private readonly lanes: Record<PlayerTag, Lane>;

  constructor(tex: Record<string, Texture>) {
    this.view.label = "bouncy-hurdles-2p-ar";
    this.track.texture = tex.ar_track_2p!;
    this.lanes = { p1: new Lane("p1", tex), p2: new Lane("p2", tex) };
    this.view.addChild(this.track, this.lanes.p1.root, this.lanes.p2.root);
  }

  clearRound(): void {
    this.lanes.p1.clear();
    this.lanes.p2.clear();
  }

  handle(player: PlayerTag, e: BouncyHurdlesEvent): void {
    const L = this.lanes[player];
    switch (e.type) {
      case "hurdle_approaching": {
        L.hideCue();
        const s = L.sprite("cue_jump_up");
        const x = player === "p1" ? L.cx - 330 : L.cx + 330;
        s.position.set(x, 560);
        s.scale.set(0.8);
        const label = displayText("JUMP!", 38, 0xffffff);
        label.anchor.set(0.5);
        label.position.set(x, 700);
        L.cueLayer.addChild(s, label);
        L.cue = { sprite: s, label, age: 0, index: e.hurdle.index };
        break;
      }
      case "hurdle_cleared": {
        if (L.cue && L.cue.index === e.hurdle.index) L.hideCue();
        const c = new Container();
        const burst = L.sprite("fx_hop_burst");
        const stars = L.sprite("fx_hop_stars");
        stars.position.set(0, -60);
        c.addChild(burst, stars);
        c.position.set(L.cx, JUMP_LINE_Y - 60);
        c.scale.set(0.85);
        L.fxLayer.addChild(c);
        L.fx.push({
          view: c,
          age: 0,
          life: 750,
          update: (p) => {
            const k = Math.min(1, p / 0.33);
            c.scale.set(0.85 * (0.7 + 0.3 * k));
            stars.y = -60 - 90 * p;
            c.alpha = p > 0.7 ? 1 - (p - 0.7) / 0.3 : 1;
          },
        });
        const gold = e.hurdle.kind === "gold";
        L.callout("hud_callout_hop", gold || e.streak >= 3 ? "SUPER JUMP!" : e.perfect ? "PERFECT HOP!" : "NICE HOP!", 330);
        break;
      }
      case "hurdle_stumbled": {
        if (L.cue && L.cue.index === e.hurdle.index) L.hideCue();
        const v = L.views.get(e.hurdle.index);
        if (v) {
          v.knocked = true;
          v.body.texture = L.texture("hurdle_knocked");
          v.body.anchor.set(0.5, 0.85);
        }
        L.wobbleMs = 600;
        const c = new Container();
        const dust = L.sprite("fx_knock_dust");
        dust.anchor.set(0.5, 0.7);
        const x = L.sprite("fx_knock_x");
        x.position.set(0, -90);
        c.addChild(dust, x);
        c.scale.set(0.85);
        c.position.set(L.cx, JUMP_LINE_Y + 10);
        L.fxLayer.addChild(c);
        L.fx.push({
          view: c,
          age: 0,
          life: 900,
          update: (p) => {
            c.alpha = p > 0.7 ? 1 - (p - 0.7) / 0.3 : 1;
          },
        });
        L.callout("hud_callout_knock", "WHOOPS!", 330);
        break;
      }
      case "race_finished": {
        L.tapeBroken = true;
        L.tapeBreakMs = 0;
        L.hideCue();
        L.callout("hud_callout_hop", "FINISH!", 330);
        break;
      }
      default:
        break;
    }
  }

  update(dtMs: number, f: Frame2P): void {
    this.updateLane(dtMs, this.lanes.p1, f.p1, f.racing);
    this.updateLane(dtMs, this.lanes.p2, f.p2, f.racing);
  }

  private updateLane(dtMs: number, L: Lane, f: LaneFrame, racing: boolean): void {
    const items: { baselineY: number; view: Container }[] = [];
    const seen = new Set<number>();
    for (const h of f.hurdles) {
      const y = yForGap(h.gapUnits);
      if (y < 600 || y > 1180) continue;
      seen.add(h.index);
      let v = L.views.get(h.index);
      if (!v) {
        const root = new Container();
        const shadow = new Sprite(L.texture("hurdle_floor_shadow"));
        shadow.anchor.set(0.5);
        const body = new Sprite(L.texture(h.kind === "gold" ? "hurdle_bonus_gold" : "hurdle_standard"));
        body.anchor.set(0.5, 0.94);
        root.addChild(shadow, body);
        L.hurdleLayer.addChild(root);
        v = { root, body, knocked: false };
        L.views.set(h.index, v);
      }
      // Lane centre follows perspective toward the vanishing point.
      const cx = 960 + (L.cx - 960) * ((y - 560) / (JUMP_LINE_Y - 560));
      v.root.position.set(cx, y);
      v.root.scale.set(scaleForY(y) * ART_SCALE_2P);
      v.root.alpha = fadeInAlpha(y) * (h.outcome === "cleared" && h.gapUnits < -0.35 ? Math.max(0, 1 + (h.gapUnits + 0.35) * 3) : 1);
      items.push({ baselineY: y, view: v.root });
    }
    for (const [i, v] of L.views) {
      if (!seen.has(i)) {
        v.root.destroy({ children: true });
        L.views.delete(i);
      }
    }
    sortBackToFront(items).forEach((it, i) => L.hurdleLayer.setChildIndex(it.view, i));

    const fy = yForGap(f.finishGapUnits);
    if (racing && fy > 600 && fy < 1200 && !L.tapeBroken) {
      L.finishTape.visible = true;
      L.finishTape.position.set(960 + (L.cx - 960) * ((fy - 560) / (JUMP_LINE_Y - 560)), fy);
      L.finishTape.scale.set(scaleForY(fy) * ART_SCALE_2P);
      L.finishTape.alpha = fadeInAlpha(fy);
    } else if (!L.tapeBroken) {
      L.finishTape.visible = false;
    }
    if (L.tapeBroken) {
      L.tapeBreakMs += dtMs;
      const k = Math.min(1, L.tapeBreakMs / 500);
      L.finishTape.visible = true;
      L.finishTape.position.set(L.cx, JUMP_LINE_Y + 40);
      L.finishTape.scale.set(ART_SCALE_2P * (1 + 0.1 * k), ART_SCALE_2P * (1 - 0.6 * k));
      L.finishTape.alpha = 1 - k * 0.8;
    }

    const g = L.mark;
    g.clear();
    if (racing) {
      const lift = f.jumpHeight01 * 130;
      g.ellipse(L.cx, JUMP_LINE_Y + 70 - lift, 100, 22).fill({ color: 0xfff6e3, alpha: f.airborne ? 0.55 : 0.3 });
    }

    if (L.wobbleMs > 0) {
      L.wobbleMs = Math.max(0, L.wobbleMs - dtMs);
      L.root.x = Math.sin(L.wobbleMs / 30) * 8 * (L.wobbleMs / 600);
    } else {
      L.root.x = 0;
    }
    if (L.cue) {
      L.cue.age += dtMs;
      const bob = Math.sin(L.cue.age / 120) * 12;
      L.cue.sprite.y = 560 + bob;
      L.cue.label.y = 700 + bob;
    }
    for (const fx of L.fx) {
      fx.age += dtMs;
      fx.update(Math.min(1, fx.age / fx.life));
    }
    const dead = L.fx.filter((fx) => fx.age >= fx.life);
    for (const fx of dead) fx.view.destroy({ children: true });
    L.fx = L.fx.filter((fx) => fx.age < fx.life);
  }

  destroy(): void {
    this.view.destroy({ children: true });
  }
}
