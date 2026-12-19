import { Assets, Container, Graphics, Sprite, type Texture } from "pixi.js";
import { ESPRESSO, displayText } from "../bouncy-hurdles/renderer.ts";
import type { BallState, CoconutKickEvent, TargetState } from "./sim.ts";
import { ENGINEERING, TUNABLES, type Difficulty, type TargetType } from "./tunables.ts";
import { ballDisplayScale, shadowScale } from "./projection.ts";

export { ESPRESSO, displayText };

export const KICK_ASSETS = [
  "ar_kick_zone_arc",
  "ball_coconut_soccer",
  "ball_floor_shadow",
  "ball_golden_bonus",
  "cue_kick_ring",
  "fx_bonus_burst",
  "fx_kick_impact",
  "fx_kick_trail",
  "fx_target_pop",
  "hud_callout_bonus50",
  "hud_callout_pts10",
  "hud_callout_pts5",
  "hud_pill_back",
  "hud_pill_combo_kick",
  "hud_pill_score_kick",
  "hud_pill_timer",
  "target_bullseye_gold",
  "target_bullseye_moving",
  "target_bullseye_standard",
] as const;

const HUB_ASSETS = ["hud_btn_primary", "hud_btn_secondary", "hud_panel_results"] as const;

export async function loadCoconutKickTextures(): Promise<Record<string, Texture>> {
  const out: Record<string, Texture> = {};
  await Promise.all([
    ...KICK_ASSETS.map(async (n) => {
      out[n] = await Assets.load<Texture>({ alias: "ck/" + n, src: "./assets/coconut-kick/" + n + ".png" });
    }),
    ...HUB_ASSETS.map(async (n) => {
      out["hub/" + n] = await Assets.load<Texture>({ alias: "hub/" + n, src: "./assets/hub/" + n + ".png" });
    }),
  ]);
  return out;
}

const TARGET_SPRITE: Record<TargetType, string> = { standard: "target_bullseye_standard", moving: "target_bullseye_moving", gold_bonus: "target_bullseye_gold" };

export interface KickRenderFrame {
  balls: BallState[];
  targets: TargetState[];
  difficulty: Difficulty;
  playing: boolean;
  timeMs: number;
}

interface Fx {
  view: Container;
  age: number;
  life: number;
  kind: "pop" | "burst" | "callout" | "impact" | "banner";
  vy: number;
}

interface TrailPoint {
  x: number;
  y: number;
  depth: number;
}

/** Live-camera AR renderer for Coconut Kick. */
export class CoconutKickRenderer {
  readonly view = new Container();
  private readonly tex: Record<string, Texture>;
  private readonly zone = new Sprite();
  private readonly rings = new Container();
  private readonly targetLayer = new Container();
  private readonly shadowLayer = new Container();
  private readonly trail = new Graphics();
  private readonly ballLayer = new Container();
  private readonly fxLayer = new Container();
  private readonly targetSprites = new Map<number, Sprite>();
  private readonly ballSprites = new Map<number, { ball: Sprite; shadow: Sprite; ring: Sprite }>();
  private readonly trails = new Map<number, TrailPoint[]>();
  private fx: Fx[] = [];
  private timeMs = 0;

  constructor(tex: Record<string, Texture>) {
    this.tex = tex;
    this.view.label = "coconut-kick-ar";
    this.zone.texture = tex.ar_kick_zone_arc!;
    this.zone.alpha = 0.8;
    this.view.addChild(this.zone, this.rings, this.targetLayer, this.shadowLayer, this.trail, this.ballLayer, this.fxLayer);
  }

  clearRound(): void {
    for (const f of this.fx) f.view.destroy({ children: true });
    this.fx = [];
    for (const s of this.targetSprites.values()) s.destroy();
    this.targetSprites.clear();
    for (const s of this.ballSprites.values()) {
      s.ball.destroy();
      s.shadow.destroy();
      s.ring.destroy();
    }
    this.ballSprites.clear();
    this.trails.clear();
    this.trail.clear();
  }

  private addFx(view: Container, life: number, kind: Fx["kind"], vy = 0): void {
    this.fxLayer.addChild(view);
    this.fx.push({ view, age: 0, life, kind, vy });
  }

  private spriteFx(name: string, x: number, y: number, scale: number, life: number, kind: Fx["kind"], vy = 0): Sprite {
    const s = new Sprite(this.tex[name]!);
    s.anchor.set(0.5);
    s.position.set(x, y);
    s.scale.set(scale);
    this.addFx(s, life, kind, vy);
    return s;
  }

  handle(e: CoconutKickEvent): void {
    switch (e.type) {
      case "kick_launched": {
        const b = this.ballSprites.get(e.ballId);
        if (b) this.spriteFx("fx_kick_impact", b.ball.x, b.ball.y, 0.8, 350, "impact");
        this.trails.set(e.ballId, []);
        break;
      }
      case "target_hit": {
        const gold = e.targetType === "gold_bonus";
        this.spriteFx(gold ? "fx_bonus_burst" : "fx_target_pop", e.x, e.y, gold ? 1.1 : 0.9, 600, gold ? "burst" : "pop");
        const callout = gold ? "hud_callout_bonus50" : e.targetType === "moving" ? "hud_callout_pts10" : "hud_callout_pts5";
        const c = new Container();
        const art = new Sprite(this.tex[callout]!);
        art.anchor.set(0.5);
        c.addChild(art);
        // Designer callout badges are blank pills: draw the awarded points on them.
        const pts = displayText("+" + e.points, gold ? 52 : 44, gold ? 0xe0661a : 0xd8402f, false);
        pts.anchor.set(0.5);
        pts.position.set(0, gold ? -12 : 0);
        c.addChild(pts);
        if (gold) {
          const sub = displayText("BONUS!", 28, 0xe0661a, false);
          sub.anchor.set(0.5);
          sub.position.set(0, 30);
          c.addChild(sub);
        } else if (e.isGolden) {
          const sub = displayText("GOLD x2", 22, 0xc07a1a, false);
          sub.anchor.set(0.5);
          sub.position.set(0, art.height / 2 + 14);
          c.addChild(sub);
        }
        c.position.set(Math.min(1700, e.x + (gold ? 330 : 200)), e.y - 20);
        c.scale.set(1);
        this.addFx(c, 950, "callout", -36 / 950);
        if (e.streak >= 2 && e.multiplier > (e.isGolden ? 2 : 1)) {
          const m = e.multiplier / (e.isGolden ? 2 : 1);
          const s = displayText("x" + m + " STREAK!", 44, 0xffd93b);
          s.anchor.set(0.5);
          s.position.set(e.x, e.y + 120);
          this.addFx(s, 950, "callout", -36 / 950);
        }
        this.trails.delete(e.ballId);
        break;
      }
      case "kick_miss":
        this.trails.delete(e.ballId);
        break;
      case "finale_started": {
        const c = new Container();
        const bg = new Graphics().roundRect(-380, -64, 760, 128, 64).fill({ color: 0xffb72b, alpha: 0.95 }).stroke({ width: 8, color: ESPRESSO });
        const t = displayText("BONUS FINALE!", 72, 0xffffff);
        t.anchor.set(0.5);
        c.addChild(bg, t);
        c.position.set(960, 680);
        this.addFx(c, 2600, "banner");
        break;
      }
      default:
        break;
    }
  }

  update(dtMs: number, f: KickRenderFrame): void {
    this.timeMs += dtMs;
    const tier = TUNABLES.difficulties[f.difficulty];
    this.zone.visible = true;

    // targets
    const seenT = new Set<number>();
    for (const t of f.targets) {
      seenT.add(t.id);
      let s = this.targetSprites.get(t.id);
      if (!s) {
        s = new Sprite(this.tex[TARGET_SPRITE[t.type]]!);
        s.anchor.set(0.5);
        this.targetLayer.addChild(s);
        this.targetSprites.set(t.id, s);
      }
      const base = TUNABLES.targets[t.type].baseRadiusPx;
      const k = (t.radiusPx / base) * (t.type === "gold_bonus" ? 1 + 0.04 * Math.sin(this.timeMs / 180) : 1);
      s.scale.set(k);
      s.position.set(t.x, t.y);
      s.visible = f.playing;
    }
    for (const [id, s] of this.targetSprites) {
      if (!seenT.has(id)) {
        s.destroy();
        this.targetSprites.delete(id);
      }
    }

    // balls
    const seenB = new Set<number>();
    const g = this.trail;
    g.clear();
    for (const b of f.balls) {
      seenB.add(b.id);
      let v = this.ballSprites.get(b.id);
      if (!v) {
        const ring = new Sprite(this.tex.cue_kick_ring!);
        ring.anchor.set(0.5);
        const shadow = new Sprite(this.tex.ball_floor_shadow!);
        shadow.anchor.set(0.5);
        const ball = new Sprite();
        ball.anchor.set(0.5);
        this.rings.addChild(ring);
        this.shadowLayer.addChild(shadow);
        this.ballLayer.addChild(ball);
        v = { ball, shadow, ring };
        this.ballSprites.set(b.id, v);
      }
      v.ball.texture = this.tex[b.golden ? "ball_golden_bonus" : "ball_coconut_soccer"]!;
      const flying = b.phase === "kicked_in_flight";
      v.ball.position.set(b.x, b.y);
      v.ball.scale.set(ballDisplayScale(b, tier.ballScale) * 0.9);
      v.ball.rotation = flying ? b.depth * 4 : 0;
      v.ball.visible = f.playing;
      v.shadow.position.set(flying ? b.x : b.teeX, flying ? b.y + b.heightY + 40 : TUNABLES.ball.floorBounceYPx + 30);
      v.shadow.scale.set(flying ? 0.7 * flightShadow(b.depth) : shadowScale(b.y, TUNABLES.ball.floorBounceYPx, TUNABLES.ball.maxBounceHeightPx));
      v.shadow.alpha = flying ? 0.35 : 0.8;
      v.shadow.visible = f.playing;
      const ready = b.phase === "strike_zone";
      v.ring.visible = f.playing && ready;
      v.ring.position.set(b.teeX, TUNABLES.ball.floorBounceYPx + 10);
      const pulse = 0.95 + 0.13 * (0.5 + 0.5 * Math.sin(this.timeMs / 260 + b.id));
      v.ring.scale.set(pulse * (b.golden ? 1.1 : 1));
      v.ring.alpha = 0.85;

      if (flying) {
        const pts = this.trails.get(b.id) ?? [];
        pts.push({ x: b.x, y: b.y, depth: b.depth });
        if (pts.length > 14) pts.shift();
        this.trails.set(b.id, pts);
        for (let i = 1; i < pts.length; i++) {
          const a = pts[i - 1]!;
          const c = pts[i]!;
          g.moveTo(a.x, a.y).lineTo(c.x, c.y).stroke({ width: 26 * (i / pts.length) * flightShadow(c.depth) + 4, color: b.golden ? 0xffd93b : 0xfff1c9, alpha: 0.25 + 0.5 * (i / pts.length), cap: "round" });
        }
      }
    }
    for (const [id, v] of this.ballSprites) {
      if (!seenB.has(id)) {
        v.ball.destroy();
        v.shadow.destroy();
        v.ring.destroy();
        this.ballSprites.delete(id);
        this.trails.delete(id);
      }
    }
    void ENGINEERING;

    // fx
    const keep: Fx[] = [];
    for (const fx of this.fx) {
      fx.age += dtMs;
      const p = fx.age / fx.life;
      if (p >= 1) {
        fx.view.destroy({ children: true });
        continue;
      }
      if (fx.kind === "callout") {
        fx.view.y += fx.vy * dtMs;
        fx.view.alpha = p < 0.7 ? 1 : 1 - (p - 0.7) / 0.3;
      } else if (fx.kind === "banner") {
        fx.view.alpha = p < 0.1 ? p / 0.1 : p > 0.8 ? (1 - p) / 0.2 : 1;
        fx.view.scale.set(0.8 + 0.2 * Math.min(1, p / 0.15));
      } else {
        fx.view.scale.set(fx.view.scale.x * (1 + dtMs * 0.0012));
        fx.view.alpha = 1 - p;
      }
      keep.push(fx);
    }
    this.fx = keep;
  }

  destroy(): void {
    this.view.destroy({ children: true });
  }
}

function flightShadow(depth: number): number {
  return 1 - 0.28 * Math.max(0, Math.min(1, depth));
}
