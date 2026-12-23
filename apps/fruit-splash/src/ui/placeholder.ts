import { Container, Graphics, Text, TextStyle } from "pixi.js";
import { DESIGN_HEIGHT, DESIGN_WIDTH } from "../layout.ts";
import type { Banner } from "../boot.ts";

const FONT = "system-ui, 'Segoe UI', sans-serif";

/** FS-1 placeholder: a clean 1920x1080 frame with guides. Replaced by real scenes in FS-4. */
export function buildPlaceholderFrame(scene: string | null): Container {
  const c = new Container();
  c.label = "placeholder";

  const bg = new Graphics().rect(0, 0, DESIGN_WIDTH, DESIGN_HEIGHT).fill(0x8fd3f4);
  c.addChild(bg);

  // Frame edge and Designer safe margins (80 x, 60 y) so the letterbox fit is easy to check on the TV.
  const guides = new Graphics()
    .rect(2, 2, DESIGN_WIDTH - 4, DESIGN_HEIGHT - 4).stroke({ width: 4, color: 0xffffff, alpha: 0.9 })
    .rect(80, 60, DESIGN_WIDTH - 160, DESIGN_HEIGHT - 120).stroke({ width: 3, color: 0xffffff, alpha: 0.45 })
    .moveTo(DESIGN_WIDTH / 2 - 40, DESIGN_HEIGHT / 2).lineTo(DESIGN_WIDTH / 2 + 40, DESIGN_HEIGHT / 2)
    .moveTo(DESIGN_WIDTH / 2, DESIGN_HEIGHT / 2 - 40).lineTo(DESIGN_WIDTH / 2, DESIGN_HEIGHT / 2 + 40)
    .stroke({ width: 3, color: 0xffffff, alpha: 0.6 });
  c.addChild(guides);

  const title = new Text({
    text: "Fruit Splash",
    style: new TextStyle({ fontFamily: FONT, fontSize: 120, fontWeight: "800", fill: 0xffffff, stroke: { color: 0x2f6b2a, width: 10 } }),
  });
  title.anchor.set(0.5);
  title.position.set(DESIGN_WIDTH / 2, 360);
  c.addChild(title);

  const sub = new Text({
    text: scene ? `FS-1 stage check  ·  scene: ${scene}` : "FS-1 stage check  ·  1920 × 1080",
    style: new TextStyle({ fontFamily: FONT, fontSize: 40, fill: 0x1f3d1c }),
  });
  sub.anchor.set(0.5);
  sub.position.set(DESIGN_WIDTH / 2, 470);
  c.addChild(sub);
  return c;
}

/** Corner markers at the exact frame corners; visible only if nothing is cropped. */
export function buildCornerMarks(): Container {
  const c = new Container();
  const g = new Graphics();
  const L = 60;
  for (const [x, y, sx, sy] of [[0, 0, 1, 1], [DESIGN_WIDTH, 0, -1, 1], [0, DESIGN_HEIGHT, 1, -1], [DESIGN_WIDTH, DESIGN_HEIGHT, -1, -1]] as const) {
    g.moveTo(x + sx * L, y).lineTo(x, y).lineTo(x, y + sy * L);
  }
  g.stroke({ width: 10, color: 0xffd23f });
  c.addChild(g);
  return c;
}

export class StatusPanel {
  readonly view = new Text({
    text: "",
    style: new TextStyle({ fontFamily: "ui-monospace, Menlo, monospace", fontSize: 26, fill: 0x10240e, lineHeight: 34 }),
  });
  constructor() {
    this.view.position.set(100, 80);
  }
  set(lines: string[]): void {
    this.view.text = lines.join("\n");
  }
}

export class CameraBannerView {
  readonly view = new Container();
  constructor(banner: Banner) {
    const w = 1100;
    const h = banner.hint ? 380 : 320;
    const box = new Graphics().roundRect(-w / 2, -h / 2, w, h, 36).fill({ color: 0xfff7e0, alpha: 0.97 }).stroke({ width: 6, color: 0xd9534f });
    this.view.addChild(box);
    const title = new Text({ text: banner.title, style: new TextStyle({ fontFamily: FONT, fontSize: 60, fontWeight: "800", fill: 0xb23a36 }) });
    title.anchor.set(0.5);
    title.position.set(0, -h / 2 + 80);
    this.view.addChild(title);
    const body = new Text({
      text: banner.lines.join("\n"),
      style: new TextStyle({ fontFamily: FONT, fontSize: 44, fill: 0x2b2b2b, align: "center", lineHeight: 58 }),
    });
    body.anchor.set(0.5, 0);
    body.position.set(0, -h / 2 + 130);
    this.view.addChild(body);
    if (banner.hint) {
      const hint = new Text({ text: banner.hint, style: new TextStyle({ fontFamily: FONT, fontSize: 32, fill: 0x5a5a5a }) });
      hint.anchor.set(0.5);
      hint.position.set(0, h / 2 - 50);
      this.view.addChild(hint);
    }
    this.view.position.set(DESIGN_WIDTH / 2, DESIGN_HEIGHT / 2 + 60);
  }
}

export class SoundPrompt {
  readonly view = new Text({
    text: "Press OK or tap for sound  ·  M mutes",
    style: new TextStyle({ fontFamily: FONT, fontSize: 34, fill: 0x1f3d1c }),
  });
  constructor() {
    this.view.anchor.set(0.5);
    this.view.position.set(DESIGN_WIDTH / 2, DESIGN_HEIGHT - 100);
  }
}
