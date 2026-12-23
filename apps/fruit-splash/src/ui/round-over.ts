import { Container, Graphics, Sprite } from "pixi.js";
import tunables from "../../public-tunables/gameplay-tunables.json" with { type: "json" };
import { tex } from "../render/assets.ts";
import { INK, label } from "./theme.ts";
import { WaveHoldButton, rectContains, type HoverPoint, type Rect } from "./wave-hold.ts";

const RO = tunables.modes.arcade_60s.round_over;
export const ROUND_OVER_LOCKOUT_MS: number = RO.input_lockout_ms;
export const ROUND_OVER_CARD_IN_MS: number = RO.card_in_ms;
export const ROUND_OVER_DIM_ALPHA: number = RO.dim_alpha;

export type RoundOverChoice = "again" | "toddler";

export const PLAY_AGAIN_RECT: Rect = { x: 748 - 197, y: 795 - 53, w: 395, h: 105 };
export const TODDLER_MODE_RECT: Rect = { x: 1172 - 197, y: 795 - 53, w: 395, h: 105 };

export interface RoundOverStats {
  score: number;
  best: number;
  sliced: number;
  maxCombo: number;
  newBest: boolean;
}

/** Input gate: ignores everything for lockoutMs after the card appears. */
export class InputLockout {
  private elapsed = 0;
  readonly lockoutMs: number;
  constructor(lockoutMs = ROUND_OVER_LOCKOUT_MS) {
    this.lockoutMs = lockoutMs;
  }
  update(dtMs: number): void {
    this.elapsed += Math.max(0, dtMs);
  }
  get locked(): boolean {
    return this.elapsed < this.lockoutMs;
  }
  reset(): void {
    this.elapsed = 0;
  }
}

function sprite(id: string, x: number, y: number, scale = 1, rotDeg = 0): Sprite {
  const s = new Sprite(tex(id));
  s.anchor.set(0.5);
  s.position.set(x, y);
  s.scale.set(scale);
  s.rotation = (rotDeg * Math.PI) / 180;
  return s;
}

/** Round Over celebration, matching mock_round_over.png. */
export class RoundOverScreen {
  readonly view = new Container();
  readonly againHold = new WaveHoldButton("again", PLAY_AGAIN_RECT);
  readonly toddlerHold = new WaveHoldButton("toddler", TODDLER_MODE_RECT);
  readonly lockout = new InputLockout();
  private card = new Container();
  private dim = new Graphics();
  private rings = new Container();
  private ageMs = 0;
  private scoreText: ReturnType<typeof label>;
  private bestText: ReturnType<typeof label>;
  private slicedText: ReturnType<typeof label>;
  private comboText: ReturnType<typeof label>;
  private ribbon = new Container();

  constructor() {
    const v = this.view;
    v.label = "round-over";
    this.dim.rect(0, 0, 1920, 1080).fill(0x2a1c12);
    v.addChild(this.dim);
    v.addChild(sprite("fx_splash_rainbow", 500, 240, 1.1));
    v.addChild(sprite("fx_splash_rainbow", 1430, 260, 1.0));
    v.addChild(this.card);
    const c = this.card;
    c.addChild(sprite("hud_panel_round_over", 960, 560));
    this.ribbon.addChild(sprite("hud_ribbon_new_best", 960, 218, 1.08));
    const rib = label("NEW BEST!", { size: 44, stroke: 5 });
    rib.position.set(960, 216);
    this.ribbon.addChild(rib);
    c.addChild(this.ribbon);
    c.addChild(sprite("fruit_starfruit_whole", 560, 290, 0.5, -14));
    c.addChild(sprite("fruit_watermelon_half_r", 1360, 290, 0.48, 22));

    const hdr = label("ROUND OVER!", { size: 64, stroke: 7 });
    hdr.position.set(960, 300);
    c.addChild(hdr);

    c.addChild(new Graphics().roundRect(545, 396, 395, 284, 30).fill(0xfff5d6).stroke({ color: INK, width: 5 }));
    const fl = label("FINAL SCORE", { font: "label", size: 28, fill: 0x8a643c });
    fl.position.set(742, 448);
    this.scoreText = label("0", { size: 102, fill: 0xff8a1f, stroke: 6 });
    this.scoreText.position.set(742, 558);
    const sub = label("60s ARCADE", { font: "label", size: 28, fill: 0x8a643c });
    sub.position.set(742, 622);
    c.addChild(fl, this.scoreText, sub);

    c.addChild(new Graphics().roundRect(975, 396, 400, 130, 26).fill(0xffecf4).stroke({ color: INK, width: 5 }));
    const bl = label("BEST", { font: "label", size: 28, fill: 0xba2e66 });
    bl.position.set(1085, 461);
    this.bestText = label("0", { size: 62, fill: 0xff4b8b, stroke: 5 });
    this.bestText.position.set(1245, 461);
    c.addChild(bl, this.bestText);

    c.addChild(new Graphics().roundRect(975, 550, 400, 130, 26).fill(0xebfae0).stroke({ color: INK, width: 5 }));
    const xl = label("SLICED", { font: "label", size: 28, fill: 0x2d8a3a });
    xl.position.set(1095, 615);
    this.slicedText = label("0", { size: 62, fill: 0x43c653, stroke: 5 });
    this.slicedText.position.set(1255, 615);
    c.addChild(xl, this.slicedText);

    this.comboText = label("", { font: "label", size: 24, fill: 0x8a643c });
    this.comboText.position.set(742, 656);
    c.addChild(this.comboText);

    c.addChild(sprite("hud_btn_play_again", 748, 795, 0.94));
    c.addChild(sprite("hud_btn_secondary", 1172, 795, 0.94));
    const b1 = label("PLAY AGAIN", { size: 40, stroke: 5 });
    b1.position.set(748, 791);
    const b2 = label("TODDLER MODE", { size: 40, stroke: 5 });
    b2.position.set(1172, 791);
    c.addChild(b1, b2, this.rings);
    v.visible = false;
  }

  show(stats: RoundOverStats): void {
    this.scoreText.text = String(stats.score);
    this.bestText.text = String(stats.best);
    this.slicedText.text = String(stats.sliced);
    this.comboText.text = stats.maxCombo >= 2 ? "Best combo x" + stats.maxCombo : "";
    this.ribbon.visible = stats.newBest;
    this.ageMs = 0;
    this.lockout.reset();
    this.againHold.reset();
    this.toddlerHold.reset();
    this.view.visible = true;
  }

  hide(): void {
    this.view.visible = false;
  }

  /** Advances animation and holds. Returns a choice when a hold completes (never while locked). */
  update(dtMs: number, points: readonly HoverPoint[]): RoundOverChoice | null {
    if (!this.view.visible) return null;
    this.ageMs += dtMs;
    this.lockout.update(dtMs);
    const k = Math.min(1, this.ageMs / ROUND_OVER_CARD_IN_MS);
    const ease = 1 - Math.pow(1 - k, 3);
    this.card.alpha = ease;
    this.card.scale.set(0.85 + 0.15 * ease + (k < 1 ? 0 : 0));
    this.card.pivot.set(960, 560);
    this.card.position.set(960, 560 + (1 - ease) * 40);
    this.dim.alpha = ROUND_OVER_DIM_ALPHA * ease;

    if (this.lockout.locked) {
      this.againHold.reset();
      this.toddlerHold.reset();
      this.drawRings();
      return null;
    }
    const a = this.againHold.update(dtMs, points);
    const t = this.toddlerHold.update(dtMs, points);
    this.drawRings();
    if (a) return "again";
    if (t) return "toddler";
    return null;
  }

  clickAt(x: number, y: number): RoundOverChoice | null {
    if (!this.view.visible || this.lockout.locked) return null;
    if (rectContains(PLAY_AGAIN_RECT, x, y)) return "again";
    if (rectContains(TODDLER_MODE_RECT, x, y)) return "toddler";
    return null;
  }

  /** Keyboard confirm: Enter/Space = Play Again. */
  keyChoice(): RoundOverChoice | null {
    if (!this.view.visible || this.lockout.locked) return null;
    return "again";
  }

  private drawRings(): void {
    this.rings.removeChildren().forEach((c) => c.destroy());
    const ring = (cx: number, p: number, color: number) => {
      if (p <= 0) return;
      const g = new Graphics();
      g.arc(cx, 795, 62, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * p).stroke({ color, width: 8, cap: "round" });
      this.rings.addChild(g);
    };
    ring(748, this.againHold.progress, 0xffffff);
    ring(1172, this.toddlerHold.progress, 0xffffff);
  }
}
