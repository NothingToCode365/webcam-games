import { Container, Graphics, Sprite } from "pixi.js";
import { tex } from "../render/assets.ts";
import { INK, label } from "./theme.ts";
import { WaveHoldButton, type HoverPoint, type Rect } from "./wave-hold.ts";

export type TitleChoice = "toddler" | "arcade";

export const TODDLER_CARD: Rect = { x: 615 - 310, y: 580 - 180, w: 620, h: 360 };
export const ARCADE_CARD: Rect = { x: 1305 - 310, y: 580 - 180, w: 620, h: 360 };

function deco(id: string, x: number, y: number, scale: number, rotDeg: number): Sprite {
  const s = new Sprite(tex(id));
  s.anchor.set(0.5);
  s.position.set(x, y);
  s.scale.set(scale);
  s.rotation = (rotDeg * Math.PI) / 180;
  return s;
}

function progressRing(x: number, y: number, radius: number, progress: number, color: number): Graphics {
  const g = new Graphics();
  if (progress <= 0) return g;
  g.circle(x, y, radius).stroke({ color: 0xffffff, alpha: 0.55, width: 10 });
  g.arc(x, y, radius, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress).stroke({ color, width: 10, cap: "round" });
  return g;
}

/** Title screen matching mock_title.png. */
export class TitleScreen {
  readonly view = new Container();
  readonly toddlerHold = new WaveHoldButton("toddler", TODDLER_CARD);
  readonly arcadeHold = new WaveHoldButton("arcade", ARCADE_CARD);
  arcadeBest: number | null = null;
  private ringLayer = new Container();
  private prompt = new Container();
  private arcadeBadge: ReturnType<typeof label>;
  private notice = label("", { font: "label", size: 30, fill: INK });
  private noticeMs = 0;
  showPrompt = true;

  constructor() {
    const v = this.view;
    v.label = "title";
    v.addChild(deco("fx_splash_orange", 185, 365, 0.68, 0));
    v.addChild(deco("fruit_orange_whole", 178, 362, 0.76, 16));
    v.addChild(deco("fruit_strawberry_whole", 1690, 365, 0.72, -18));
    v.addChild(deco("fruit_banana_whole", 1680, 810, 0.72, 22));
    v.addChild(deco("fruit_watermelon_whole", 225, 815, 0.74, -14));
    v.addChild(deco("fx_splash_rainbow", 960, 215, 1.15, 0));

    const logo = label("FRUIT SPLASH", { size: 142, fill: 0xffe84a, stroke: 14, shadow: true });
    logo.position.set(960, 178);
    v.addChild(logo);

    const pill = new Graphics().roundRect(700, 266, 520, 58, 29).fill({ color: 0xfffdf5, alpha: 0.95 }).stroke({ color: INK, width: 5 });
    v.addChild(pill);
    const sub = label("MESSY MONKEYS ORCHARD", { font: "label", size: 34, fill: INK });
    sub.position.set(960, 295);
    v.addChild(sub);

    v.addChild(deco("hud_card_mode_toddler", 615, 580, 1, 0));
    v.addChild(deco("hud_card_mode_arcade", 1305, 580, 1, 0));
    v.addChild(deco("fruit_starfruit_whole", 435, 625, 0.62, -10));
    v.addChild(deco("fruit_watermelon_half_l", 485, 675, 0.5, -24));
    v.addChild(deco("fruit_pineapple_whole", 1125, 615, 0.56, 10));
    v.addChild(deco("hazard_stinky_boot", 1185, 668, 0.44, -14));

    const h1 = label("TODDLER ENDLESS", { size: 48, stroke: 6 });
    h1.position.set(615, 452);
    v.addChild(h1);
    const h2 = label("60s ARCADE", { size: 48, stroke: 6 });
    h2.position.set(1305, 452);
    v.addChild(h2);

    const line = (text: string, x: number, y: number, fill: number) => {
      const t = label(text, { font: "label", size: 30, fill });
      t.anchor.set(0, 0.5);
      t.position.set(x, y);
      v.addChild(t);
    };
    line("No timer, no hazards", 545, 558, INK);
    line("Slow arcs & fruit showers", 545, 608, 0x55703e);
    line("60-second juicy frenzy", 1242, 558, INK);
    line("Combos & silly boots!", 1242, 608, 0xa65418);

    v.addChild(new Graphics().roundRect(545, 658, 300, 56, 28).fill(0x43c653).stroke({ color: INK, width: 5 }));
    const b1 = label("WAVE TO PLAY", { font: "badge", size: 24, stroke: 4 });
    b1.position.set(695, 686);
    v.addChild(b1);

    v.addChild(new Graphics().roundRect(1242, 658, 300, 56, 28).fill(0xff8a1f).stroke({ color: INK, width: 5 }));
    this.arcadeBadge = label("WAVE TO PLAY", { font: "badge", size: 24, stroke: 4 });
    this.arcadeBadge.position.set(1392, 686);
    v.addChild(this.arcadeBadge);

    v.addChild(this.ringLayer);

    // bottom prompt pill
    this.prompt.addChild(new Graphics().roundRect(660, 868, 600, 70, 35).fill({ color: 0xfffdf5, alpha: 0.94 }).stroke({ color: INK, width: 5 }));
    const p = label("Wave hands or press OK for sound", { font: "label", size: 32, fill: INK });
    p.position.set(960, 903);
    this.prompt.addChild(p);
    v.addChild(this.prompt);

    this.notice.position.set(1305, 790);
    this.notice.visible = false;
    v.addChild(this.notice);
  }

  /** Shows BEST: n when a best exists, otherwise WAVE TO PLAY. */
  setBest(best: number): void {
    this.arcadeBest = best;
    this.arcadeBadge.text = best > 0 ? "BEST: " + best : "WAVE TO PLAY";
  }

  /** Keyboard focus ring on one card (Left/Right arrows). */
  setFocus(c: TitleChoice | null): void {
    this.focus = c;
  }
  focus: TitleChoice | null = null;

  /** Returns a choice when a hold completes. Clicks are handled by clickAt(). */
  update(dtMs: number, points: readonly HoverPoint[]): TitleChoice | null {
    this.prompt.visible = this.showPrompt;
    if (this.noticeMs > 0) {
      this.noticeMs -= dtMs;
      if (this.noticeMs <= 0) this.notice.visible = false;
    }
    const done = this.toddlerHold.update(dtMs, points);
    const arcade = this.arcadeHold.update(dtMs, points);
    this.drawRings();
    return done ? "toddler" : arcade ? "arcade" : null;
  }

  clickAt(x: number, y: number): TitleChoice | null {
    if (x >= TODDLER_CARD.x && x <= TODDLER_CARD.x + TODDLER_CARD.w && y >= TODDLER_CARD.y && y <= TODDLER_CARD.y + TODDLER_CARD.h) return "toddler";
    if (x >= ARCADE_CARD.x && x <= ARCADE_CARD.x + ARCADE_CARD.w && y >= ARCADE_CARD.y && y <= ARCADE_CARD.y + ARCADE_CARD.h) return "arcade";
    return null;
  }

  private drawRings(): void {
    this.ringLayer.removeChildren().forEach((c) => c.destroy());
    const p = this.toddlerHold.progress;
    if (p > 0) this.ringLayer.addChild(progressRing(695, 686, 44, p, 0x43c653));
    const a = this.arcadeHold.progress;
    if (a > 0) this.ringLayer.addChild(progressRing(1392, 686, 44, a, 0xff8a1f));
    if (this.focus) {
      const r = this.focus === "toddler" ? TODDLER_CARD : ARCADE_CARD;
      this.ringLayer.addChild(new Graphics().roundRect(r.x - 8, r.y - 8, r.w + 16, r.h + 16, 44).stroke({ color: 0xffffff, width: 8, alpha: 0.9 }));
    }
  }
}
