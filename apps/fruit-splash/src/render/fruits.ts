import { Container, Graphics, Sprite } from "pixi.js";
import type { Entity, FruitSplashSim, HalfEntity } from "../game/sim.ts";
import { TUNABLES, type ModeId } from "../game/tunables.ts";
import { tex } from "./assets.ts";

export function wholeSpriteId(kind: string): string {
  return kind === "boot" ? "hazard_stinky_boot" : "fruit_" + kind + "_whole";
}

/** Whole fruits/boots, sliced halves, and the starfruit glow. */
export class FruitLayer {
  readonly view = new Container();
  private glow = new Graphics();
  private whole = new Container();
  private halvesC = new Container();
  private sprites = new Map<number, Sprite>();
  private halfSprites = new Map<number, Sprite>();
  private scale: number;

  constructor(mode: ModeId) {
    this.scale = TUNABLES.physics[mode].fruit_scale;
    this.view.addChild(this.glow, this.halvesC, this.whole);
  }

  sync(sim: FruitSplashSim, timeMs: number): void {
    this.glow.clear();
    const seen = new Set<number>();
    for (const e of sim.entities) {
      seen.add(e.id);
      let s = this.sprites.get(e.id);
      if (!s) {
        s = new Sprite(tex(wholeSpriteId(e.kind)));
        s.anchor.set(0.5);
        s.scale.set(this.scale);
        this.sprites.set(e.id, s);
        this.whole.addChild(s);
      }
      this.place(s, e);
      if (e.kind === "starfruit") {
        const pulse = 0.5 + 0.5 * Math.sin(timeMs / 180);
        this.glow.circle(e.x, e.y, 150 + 14 * pulse).fill({ color: 0xfff3a0, alpha: 0.22 + 0.1 * pulse });
        this.glow.circle(e.x, e.y, 120 + 8 * pulse).fill({ color: 0xffffff, alpha: 0.18 });
      }
    }
    for (const [id, s] of this.sprites) {
      if (!seen.has(id)) {
        s.destroy();
        this.sprites.delete(id);
      }
    }

    const seenH = new Set<number>();
    for (const h of sim.halves) {
      seenH.add(h.id);
      let s = this.halfSprites.get(h.id);
      if (!s) {
        s = new Sprite(tex("fruit_" + h.kind + (h.side < 0 ? "_half_l" : "_half_r")));
        s.anchor.set(0.5);
        s.scale.set(this.scale);
        this.halfSprites.set(h.id, s);
        this.halvesC.addChild(s);
      }
      s.position.set(h.x, h.y);
      s.rotation = h.rotation;
      s.alpha = h.alpha;
    }
    for (const [id, s] of this.halfSprites) {
      if (!seenH.has(id)) {
        s.destroy();
        this.halfSprites.delete(id);
      }
    }
  }

  private place(s: Sprite, e: Entity | HalfEntity): void {
    s.position.set(e.x, e.y);
    s.rotation = e.rotation;
  }
}
