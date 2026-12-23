import { Container, Graphics, Text, TextStyle } from "pixi.js";
import { HAND_TUNABLES } from "../tracking/config.ts";
import { taperedOutline } from "../tracking/trail.ts";
import type { HandFrame, HandState } from "../tracking/types.ts";

const colorOf = (h: HandState): number => Number.parseInt((HAND_TUNABLES.trailColors[h.id] ?? "#FFFFFF").slice(1), 16);

/** Debug view: tapered paint trails, hand cursors and per-hand velocity readouts. */
export class TrailDebugView {
  readonly view = new Container();
  private readonly trails = new Graphics();
  private readonly cursors = new Graphics();
  private readonly labels = new Map<string, Text>();

  constructor() {
    this.view.label = "trail-debug";
    this.view.addChild(this.trails, this.cursors);
    for (const id of Object.keys(HAND_TUNABLES.trailColors)) {
      const t = new Text({
        text: "",
        style: new TextStyle({ fontFamily: "ui-monospace, Menlo, monospace", fontSize: 24, fill: colorOf({ id } as HandState), stroke: { color: 0x1d2a1a, width: 4 } }),
      });
      t.anchor.set(0.5, 1);
      this.labels.set(id, t);
      this.view.addChild(t);
    }
  }

  draw(frame: HandFrame): void {
    this.trails.clear();
    this.cursors.clear();
    for (const h of frame.hands) {
      const color = colorOf(h);
      const { left, right } = taperedOutline(h.trail, HAND_TUNABLES.trailMaxWidthPx);
      if (left.length >= 2) {
        const poly = [...left, ...right.reverse()].flatMap((p) => [p.x, p.y]);
        this.trails.poly(poly).fill({ color, alpha: 0.75 });
      }
      const label = this.labels.get(h.id)!;
      if (h.present && h.position) {
        this.cursors.circle(h.position.x, h.position.y, h.slicing ? 26 : 18).stroke({ width: h.slicing ? 7 : 4, color });
        if (h.teleported) this.cursors.circle(h.position.x, h.position.y, 40).stroke({ width: 4, color: 0xff4a5a });
        label.visible = true;
        label.position.set(h.position.x, h.position.y - 48);
        label.text = `${h.id.replace("hand_", "h")}  ${Math.round(h.velocityPxS)} px/s${h.slicing ? "  SLICE" : ""}`;
      } else {
        label.visible = false;
      }
    }
  }
}
