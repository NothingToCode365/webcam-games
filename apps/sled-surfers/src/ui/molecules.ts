import { Container, Graphics, Sprite, type Text } from "pixi.js";
import type { Textures } from "../render/assets.ts";
import { labelText, numberText, plate } from "./atoms.ts";

/** Molecule: counter = plate + icon + number. */
export class Counter extends Container {
  readonly value: Text;
  private shown = "";
  constructor(t: Textures, icon: Sprite, w: number, h: number, size: number, suffix = "") {
    super();
    this.suffix = suffix;
    this.addChild(plate(t, w, h));
    icon.anchor.set(0.5);
    icon.position.set(56, h / 2);
    icon.scale.set(h > 100 ? 0.9 : 0.75);
    this.addChild(icon);
    this.value = numberText("0" + suffix, size);
    this.value.anchor.set(0, 0.5);
    this.value.position.set(108, h / 2 + 2);
    this.addChild(this.value);
    this.pivot.set(0, 0);
  }
  private suffix: string;
  set(text: string): void {
    const next = text + this.suffix;
    if (next !== this.shown) {
      this.shown = next;
      this.value.text = next;
    }
  }
}

/** Molecule: best chip = plate + flag + BEST caption over best distance. */
export class BestChip extends Container {
  readonly value: Text;
  constructor(t: Textures) {
    super();
    this.addChild(plate(t, 300, 96));
    const icon = new Sprite(t.hud_icon_distance);
    icon.anchor.set(0.5);
    icon.scale.set(0.6);
    icon.position.set(50, 48);
    this.addChild(icon);
    const caption = labelText("BEST", 24);
    caption.anchor.set(0.5);
    caption.position.set(180, 26);
    this.addChild(caption);
    this.value = numberText("0 m", 44, 5);
    this.value.anchor.set(0.5);
    this.value.position.set(180, 62);
    this.addChild(this.value);
  }
}

/** Molecule: speed chip = plate + number + MPH. */
export class SpeedChip extends Container {
  readonly value: Text;
  constructor(t: Textures) {
    super();
    this.addChild(plate(t, 300, 120));
    this.value = numberText("0", 72, 7);
    this.value.anchor.set(1, 0.5);
    this.value.position.set(190, 62);
    this.addChild(this.value);
    const mph = labelText("MPH", 34);
    mph.anchor.set(0, 0.5);
    mph.position.set(204, 70);
    this.addChild(mph);
  }
}

/** Molecule: pause button with the hands-up hold ring. */
export class PauseButton extends Container {
  private readonly ring = new Graphics();
  constructor(t: Textures) {
    super();
    const b = new Sprite(t.hud_btn_pause);
    b.anchor.set(0.5);
    b.alpha = 0.85;
    this.addChild(b, this.ring);
  }
  setHold(progress: number): void {
    this.ring.clear();
    if (progress <= 0) return;
    this.ring.arc(0, 0, 62, -Math.PI / 2, -Math.PI / 2 + progress * Math.PI * 2).stroke({ width: 10, color: 0xffffff, cap: "round" });
  }
}

/** Molecule: start prompt = plate + pictogram + caption + hold bar. */
export class StartPrompt extends Container {
  private readonly bar = new Graphics();
  readonly caption: Text;
  private readonly pic: Sprite;
  constructor(t: Textures, text: string) {
    super();
    this.addChild(plate(t, 800, 130));
    this.pic = new Sprite(t.hud_pose_arms_out);
    this.pic.anchor.set(0.5);
    this.pic.scale.set(0.6);
    this.pic.position.set(90, 65);
    this.addChild(this.pic);
    this.caption = labelText(text, 46);
    this.caption.anchor.set(0.5);
    this.caption.position.set(465, 44);
    this.addChild(this.caption);
    this.addChild(this.bar);
  }
  setProgress(p: number): void {
    this.bar.clear();
    this.bar.roundRect(190, 82, 560, 18, 9).fill({ color: 0xffffff, alpha: 0.35 });
    if (p > 0) this.bar.roundRect(190, 82, Math.max(18, 560 * Math.min(1, p)), 18, 9).fill(0x36d67a);
  }
}
