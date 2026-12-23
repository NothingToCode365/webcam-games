import { Container, Sprite } from "pixi.js";
import { TUNABLES, type FruitKind } from "../game/tunables.ts";
import { HAND_TUNABLES } from "../tracking/config.ts";
import { taperedOutline } from "../tracking/trail.ts";
import type { HandFrame, HandId } from "../tracking/types.ts";
import { coplayStar, tex } from "./assets.ts";
import { Graphics } from "pixi.js";

interface Splash {
  sprite: Sprite;
  ageMs: number;
  baseScale: number;
}

const SPLASH_LIFE_MS = 650;

/** Juice splash bursts at slice points; they pop in, then fade. */
export class SplashLayer {
  readonly view = new Container();
  private splashes: Splash[] = [];

  spawn(kind: FruitKind, x: number, y: number, angleRad: number): void {
    const id = TUNABLES.fruits[kind].splash;
    const s = new Sprite(tex(id));
    s.anchor.set(0.5);
    s.position.set(x, y);
    s.rotation = angleRad;
    const baseScale = kind === "starfruit" ? 1.15 : 1.2;
    s.scale.set(baseScale * 0.6);
    this.view.addChild(s);
    this.splashes.push({ sprite: s, ageMs: 0, baseScale });
  }

  update(dtMs: number): void {
    for (const sp of this.splashes) {
      sp.ageMs += dtMs;
      const k = Math.min(1, sp.ageMs / SPLASH_LIFE_MS);
      const pop = k < 0.2 ? 0.6 + (k / 0.2) * 0.45 : 1.05 - ((k - 0.2) / 0.8) * 0.1;
      sp.sprite.scale.set(sp.baseScale * pop);
      sp.sprite.alpha = k < 0.45 ? 1 : 1 - (k - 0.45) / 0.55;
    }
    const dead = this.splashes.filter((s) => s.ageMs >= SPLASH_LIFE_MS);
    for (const d of dead) d.sprite.destroy();
    this.splashes = this.splashes.filter((s) => s.ageMs < SPLASH_LIFE_MS);
  }
}

const TRAIL_COLORS: Record<string, string> = HAND_TUNABLES.trailColors;

export function trailColor(id: HandId | string): number {
  return Number.parseInt((TRAIL_COLORS[id] ?? "#FFFFFF").slice(1), 16);
}

function cursorAsset(id: HandId): string {
  return id === "hand_1_right" || id === "hand_3_coplay_b" ? "fx_hand_star_right" : "fx_hand_star_left";
}

/** Four-colour tapered paint trails plus star hand cursors. */
export class TrailLayer {
  readonly view = new Container();
  private g = new Graphics();
  private cursors = new Map<HandId, Sprite>();

  constructor() {
    this.view.addChild(this.g);
  }

  draw(frame: HandFrame | null): void {
    this.g.clear();
    const present = new Set<HandId>();
    if (frame) {
      for (const h of frame.hands) {
        const color = trailColor(h.id);
        const { left, right } = taperedOutline(h.trail, HAND_TUNABLES.trailMaxWidthPx);
        if (left.length >= 2) {
          const poly = [...left, ...right.reverse()].flatMap((p) => [p.x, p.y]);
          // Full-strength palette colour with a crisp white edge.
          this.g.poly(poly).fill({ color, alpha: 1 });
          this.g.poly(poly).stroke({ color: 0xffffff, alpha: 0.9, width: 3 });
        }
        if (h.present && h.position) {
          present.add(h.id);
          let c = this.cursors.get(h.id);
          if (!c) {
            c = new Sprite(tex(cursorAsset(h.id)));
            c.anchor.set(0.5);
            // Co-play stars use recoloured copies; a multiply tint on the pink/aqua art turns muddy.
            if (h.id === "hand_2_coplay_a" || h.id === "hand_3_coplay_b") c.texture = coplayStar(h.id);
            this.cursors.set(h.id, c);
            this.view.addChild(c);
          }
          c.visible = true;
          c.position.set(h.position.x, h.position.y);
          c.scale.set(h.slicing ? 1.0 : 0.9);
        }
      }
    }
    for (const [id, c] of this.cursors) if (!present.has(id)) c.visible = false;
  }
}
