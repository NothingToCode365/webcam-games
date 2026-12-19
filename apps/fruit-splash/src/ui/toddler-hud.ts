import { Container, Graphics, Sprite } from "pixi.js";
import { tex } from "../render/assets.ts";
import { INK, label } from "./theme.ts";
import { WaveHoldButton, rectContains, type HoverPoint, type Rect } from "./wave-hold.ts";

export const MENU_RECT: Rect = { x: 142 - 90, y: 86 - 39, w: 180, h: 78 };

/** Toddler Endless HUD: MENU pill, fruit counter pill, mode tag, mute pill, frenzy banner. */
export class ToddlerHud {
  readonly view = new Container();
  readonly menuHold = new WaveHoldButton("menu", MENU_RECT);
  private counter: ReturnType<typeof label>;
  private banner = new Container();
  private bannerText: ReturnType<typeof label>;
  private menuRing = new Graphics();
  private bannerAge = 0;

  constructor() {
    const v = this.view;
    v.label = "toddler-hud";
    const back = new Sprite(tex("hud_pill_back"));
    back.anchor.set(0.5);
    back.position.set(142, 86);
    v.addChild(back);
    const menu = label("MENU", { font: "label", size: 30, fill: INK });
    menu.position.set(164, 84);
    v.addChild(menu);
    v.addChild(this.menuRing);

    const pill = new Sprite(tex("hud_pill_score"));
    pill.anchor.set(0.5);
    pill.position.set(1700, 92);
    v.addChild(pill);
    const icon = new Sprite(tex("fruit_watermelon_half_l"));
    icon.anchor.set(0.5);
    icon.scale.set(0.3);
    icon.rotation = (-18 * Math.PI) / 180;
    icon.position.set(1595, 89);
    v.addChild(icon);
    this.counter = label("0", { size: 54, fill: INK });
    this.counter.position.set(1722, 92);
    v.addChild(this.counter);

    v.addChild(new Graphics().roundRect(46, 984, 304, 54, 27).fill({ color: 0xfffdf5, alpha: 0.88 }).stroke({ color: INK, width: 4 }));
    const tag = label("TODDLER ENDLESS", { font: "label", size: 26, fill: 0x2d8a3a });
    tag.position.set(198, 1011);
    v.addChild(tag);


    // Fruit Shower banner, centred under the HUD strip.
    this.banner.addChild(new Graphics().roundRect(-250, -36, 500, 72, 36).fill({ color: 0xfffdf5, alpha: 0.92 }).stroke({ color: 0xff4b8b, width: 6 }));
    this.bannerText = label("FRUIT SHOWER!", { size: 44, fill: 0xff4b8b, stroke: 6 });
    this.banner.addChild(this.bannerText);
    // Banner bottom (~94) stays above the highest fruit tops (~132), so fruit never slides behind it.
    this.banner.position.set(960, 58);
    this.banner.visible = false;
    v.addChild(this.banner);
  }

  setCount(n: number): void {
    this.counter.text = String(n);
  }


  setShower(active: boolean, dtMs: number): void {
    this.banner.visible = active;
    if (!active) {
      this.bannerAge = 0;
      return;
    }
    this.bannerAge += dtMs;
    const k = Math.min(1, this.bannerAge / 250);
    this.banner.scale.set(0.8 + 0.2 * k + 0.02 * Math.sin(this.bannerAge / 160));
    this.banner.alpha = k;
  }

  /** True when the MENU hold completes. */
  updateMenu(dtMs: number, points: readonly HoverPoint[]): boolean {
    const done = this.menuHold.update(dtMs, points);
    this.menuRing.clear();
    const p = this.menuHold.progress;
    if (p > 0) {
      this.menuRing.circle(142, 86, 50).stroke({ color: 0xffffff, alpha: 0.5, width: 8 });
      this.menuRing.arc(142, 86, 50, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * p).stroke({ color: 0x43c653, width: 8, cap: "round" });
    }
    return done;
  }

  hitMenu(x: number, y: number): boolean {
    return rectContains(MENU_RECT, x, y);
  }

}
