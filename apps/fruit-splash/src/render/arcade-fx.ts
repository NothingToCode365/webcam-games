import { Container, Graphics, Sprite } from "pixi.js";
import tunables from "../../public-tunables/gameplay-tunables.json" with { type: "json" };
import { label } from "../ui/theme.ts";
import { tex } from "./assets.ts";

export const COMBO_BADGE_MS: number = tunables.modes.arcade_60s.combo.badge_duration_ms;
export const BOOT_WOBBLE_MS: number = tunables.modes.arcade_60s.hazard_stinky_boot.hit_wobble_ms;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

interface ComboPop {
  view: Container;
  ageMs: number;
}

/** Splits "JUICY x3!" into the two lines the mock shows. */
export function splitCallout(callout: string): [string, string] {
  const i = callout.indexOf(" ");
  return i < 0 ? [callout, ""] : [callout.slice(0, i), callout.slice(i + 1)];
}

/** fx_combo_burst + two-line callout + bonus, shown for badge_duration_ms. */
export class ComboLayer {
  readonly view = new Container();
  private pops: ComboPop[] = [];

  spawn(callout: string, bonus: number, x: number, y: number): void {
    const c = new Container();
    const burst = new Sprite(tex("fx_combo_burst"));
    burst.anchor.set(0.5);
    burst.scale.set(0.95);
    burst.rotation = (-6 * Math.PI) / 180;
    // Pale warm halo behind the burst, as in mock_gameplay_arcade.png.
    const halo = new Graphics();
    halo.circle(0, 0, 215).fill({ color: 0xfff1b0, alpha: 0.22 });
    halo.circle(0, 0, 175).fill({ color: 0xfff4c2, alpha: 0.3 });
    halo.circle(0, 0, 135).fill({ color: 0xfff8d6, alpha: 0.34 });
    c.addChild(halo);
    c.addChild(burst);
    const [top, bottom] = splitCallout(callout);
    const t1 = label(top, { size: 42, stroke: 6 });
    t1.position.set(0, -25);
    const t2 = label(bottom, { size: 54, fill: 0xff4a5a, stroke: 6 });
    t2.position.set(0, 21);
    const b = label("+" + bonus, { size: 36, fill: 0xffd43b, stroke: 5 });
    b.position.set(0, 118);
    c.addChild(t1, t2, b);
    c.position.set(clamp(x, 230, 1690), clamp(y - 150, 250, 760));
    this.view.addChild(c);
    this.pops.push({ view: c, ageMs: 0 });
  }

  update(dtMs: number): void {
    for (const p of this.pops) {
      p.ageMs += dtMs;
      const k = p.ageMs / COMBO_BADGE_MS;
      const pop = k < 0.18 ? 0.4 + (k / 0.18) * 0.7 : 1.1 - Math.min(1, (k - 0.18) / 0.2) * 0.1;
      p.view.scale.set(pop);
      p.view.alpha = k < 0.7 ? 1 : Math.max(0, 1 - (k - 0.7) / 0.3);
      p.view.y -= dtMs * 0.03;
    }
    for (const p of this.pops) if (p.ageMs >= COMBO_BADGE_MS) p.view.destroy({ children: true });
    this.pops = this.pops.filter((p) => p.ageMs < COMBO_BADGE_MS);
  }

  get active(): number {
    return this.pops.length;
  }
}

interface BootFx {
  view: Container;
  boot: Sprite;
  puff: Graphics;
  callout: Container;
  ageMs: number;
  x: number;
  y: number;
}

const BOOT_FX_MS = 1100;

/** Stinky Boot hit: 480 ms wobble, stink puff, floating "BOING! -5" pill. */
export class BootFeedbackLayer {
  readonly view = new Container();
  private items: BootFx[] = [];

  spawn(x: number, y: number, callout: string, rotation = 0): void {
    const view = new Container();
    const puff = new Graphics();
    const boot = new Sprite(tex("hazard_stinky_boot"));
    boot.anchor.set(0.5);
    boot.scale.set(0.96);
    boot.rotation = rotation;
    boot.position.set(x, y);
    const c = new Container();
    c.addChild(new Graphics().roundRect(-140, -37, 280, 74, 34).fill({ color: 0xd9ff7a, alpha: 0.96 }).stroke({ color: 0x3b2314, width: 5 }));
    const t = label(callout, { size: 46, fill: 0x508a1e, stroke: 5 });
    c.addChild(t);
    c.position.set(clamp(x, 160, 1760), y - 170);
    view.addChild(puff, boot, c);
    this.view.addChild(view);
    this.items.push({ view, boot, puff, callout: c, ageMs: 0, x, y });
  }

  update(dtMs: number): void {
    for (const it of this.items) {
      it.ageMs += dtMs;
      const a = it.ageMs;
      // wobble
      if (a < BOOT_WOBBLE_MS) {
        const k = a / BOOT_WOBBLE_MS;
        const damp = 1 - k;
        it.boot.rotation = Math.sin(k * Math.PI * 6) * 0.38 * damp;
        it.boot.x = it.x + Math.sin(k * Math.PI * 6) * 14 * damp;
        const s = 0.96 * (1 + 0.12 * Math.sin(k * Math.PI) );
        it.boot.scale.set(s, 0.96 * (1 - 0.08 * Math.sin(k * Math.PI)));
      } else {
        it.boot.rotation = 0;
        it.boot.x = it.x;
      }
      // stink puff: lime bubbles rising
      it.puff.clear();
      const pk = Math.min(1, a / 800);
      for (let i = 0; i < 5; i++) {
        const ang = -Math.PI / 2 + (i - 2) * 0.45;
        const d = 60 + pk * 90 + i * 6;
        const r = 10 + (i % 3) * 5 + pk * 8;
        it.puff.circle(it.x + Math.cos(ang) * d, it.y - 40 + Math.sin(ang) * d - pk * 30, r).fill({ color: 0xa8e635, alpha: 0.75 * (1 - pk) });
      }
      // callout floats up and fades
      const ck = Math.min(1, a / BOOT_FX_MS);
      it.callout.y = it.y - 170 - ck * 50;
      it.callout.alpha = ck < 0.65 ? 1 : 1 - (ck - 0.65) / 0.35;
      it.boot.alpha = a < 600 ? 1 : Math.max(0, 1 - (a - 600) / (BOOT_FX_MS - 600));
    }
    for (const it of this.items) if (it.ageMs >= BOOT_FX_MS) it.view.destroy({ children: true });
    this.items = this.items.filter((it) => it.ageMs < BOOT_FX_MS);
  }
}
