import { Container, Graphics } from "pixi.js";
import { INK } from "./theme.ts";
import { rectContains, type Rect } from "./wave-hold.ts";

/** Small corner speaker icon, bottom-right. Mute is also on the M key. */
export const MUTE_ICON_RECT: Rect = { x: 1920 - 34 - 60, y: 1080 - 30 - 60, w: 60, h: 60 };

export class MuteButton {
  readonly view = new Container();
  private icon = new Graphics();

  constructor() {
    const { x, y, w, h } = MUTE_ICON_RECT;
    const cx = x + w / 2;
    const cy = y + h / 2;
    this.view.label = "mute-button";
    this.view.addChild(new Graphics().circle(cx, cy, 30).fill({ color: 0xfffdf5, alpha: 0.72 }).stroke({ color: INK, width: 3, alpha: 0.8 }));
    this.view.addChild(this.icon);
    this.setMuted(false);
  }

  setMuted(m: boolean): void {
    const { x, y, w, h } = MUTE_ICON_RECT;
    const cx = x + w / 2 - 3;
    const cy = y + h / 2;
    const g = this.icon;
    g.clear();
    g.poly([cx - 13, cy - 5, cx - 6, cy - 5, cx + 2, cy - 12, cx + 2, cy + 12, cx - 6, cy + 5, cx - 13, cy + 5]).fill(INK);
    if (m) {
      g.moveTo(cx + 7, cy - 7).lineTo(cx + 19, cy + 7).stroke({ color: 0xd8323f, width: 4, cap: "round" });
      g.moveTo(cx + 19, cy - 7).lineTo(cx + 7, cy + 7).stroke({ color: 0xd8323f, width: 4, cap: "round" });
    } else {
      // Sound waves drawn as filled bands (stroke arcs can leave stray connecting lines in Pixi 8).
      for (const [r0, r1] of [[7, 10], [13, 16]] as const) {
        const a0 = -Math.PI / 3.2;
        const a1 = Math.PI / 3.2;
        g.moveTo(cx + 3 + Math.cos(a0) * r1, cy + Math.sin(a0) * r1);
        g.arc(cx + 3, cy, r1, a0, a1);
        g.arc(cx + 3, cy, r0, a1, a0, true);
        g.closePath().fill(INK);
      }
    }
  }

  hit(px: number, py: number): boolean {
    return this.view.visible && rectContains(MUTE_ICON_RECT, px, py);
  }
}
