import { Container, Graphics, Sprite } from "pixi.js";
import type { Textures } from "../render/assets.ts";
import { labelText, numberText, plate } from "./atoms.ts";
import { StartPrompt } from "./molecules.ts";

/** Title screen overlay: wordmark, prototype tag, start prompt. */
export class TitleOverlay extends Container {
  readonly prompt: StartPrompt;
  constructor(t: Textures) {
    super();
    const mark = new Sprite(t.title_wordmark);
    mark.anchor.set(0.5);
    mark.scale.set(0.95);
    mark.position.set(960, 250);
    this.prompt = new StartPrompt(t, "ARMS OUT WIDE TO START");
    this.prompt.position.set(560, 880);
    const note = labelText("working title · original prototype art", 22);
    note.anchor.set(1, 1);
    note.position.set(1824, 1040);
    note.alpha = 0.8;
    this.addChild(mark, this.prompt, note);
  }
}

/** Centred message overlay for pause, arms lost and crash. */
export class MessageOverlay extends Container {
  private readonly shade = new Graphics();
  private readonly pic: Sprite;
  private readonly title;
  private readonly sub;
  private readonly card: Container;
  constructor(t: Textures) {
    super();
    this.shade.rect(0, 0, 1920, 1080).fill({ color: 0x0b1730, alpha: 0.5 });
    this.card = new Container();
    this.card.position.set(560, 400);
    this.card.addChild(plate(t, 800, 260));
    this.pic = new Sprite(t.hud_pose_arms_out);
    this.pic.anchor.set(0.5);
    this.pic.scale.set(0.8);
    this.pic.position.set(130, 130);
    this.title = labelText("", 60);
    this.title.anchor.set(0.5);
    this.title.position.set(480, 95);
    this.sub = numberText("", 40, 5);
    this.sub.anchor.set(0.5);
    this.sub.position.set(480, 175);
    this.card.addChild(this.pic, this.title, this.sub);
    this.addChild(this.shade, this.card);
    this.visible = false;
  }
  show(kind: "paused" | "lost" | null, sub = ""): void {
    this.visible = kind !== null;
    if (!kind) return;
    this.shade.visible = kind === "paused";
    this.pic.visible = kind !== "paused";
    this.title.position.x = kind === "paused" ? 400 : 480;
    this.sub.position.x = this.title.position.x;
    this.title.text = kind === "paused" ? "PAUSED" : "ARMS OUT WIDE";
    this.sub.text = sub || (kind === "paused" ? "ARMS OUT WIDE TO KEEP GOING" : "");
  }
}

/** Camera problem banner on the title screen: plate + short message, in the HUD style. */
export class CameraBanner extends Container {
  constructor(t: Textures, text: string) {
    super();
    const lines = text.split("\n").length;
    const h = 70 + lines * 58;
    const w = 1040;
    const bg = plate(t, w, h);
    bg.tint = 0xffd9d9;
    this.addChild(bg);
    const label = labelText(text, 44);
    label.style.align = "center";
    label.style.lineHeight = 58;
    label.anchor.set(0.5);
    label.position.set(w / 2, h / 2);
    this.addChild(label);
    this.position.set(960 - w / 2, 640 - h / 2);
  }
}

/** Small "Press OK for sound" prompt on the title screen while audio is locked. */
export class SoundPrompt extends Container {
  constructor(t: Textures) {
    super();
    const w = 420, h = 84;
    this.addChild(plate(t, w, h));
    const g = new Graphics();
    // speaker icon
    g.poly([28, 34, 42, 34, 60, 18, 60, 66, 42, 50, 28, 50]).fill(0xffffff);
    g.arc(62, 42, 14, -Math.PI / 3, Math.PI / 3).stroke({ width: 5, color: 0xffffff, cap: "round" });
    g.arc(62, 42, 24, -Math.PI / 3, Math.PI / 3).stroke({ width: 5, color: 0xffffff, cap: "round" });
    this.addChild(g);
    const label = labelText("Press OK for sound", 34);
    label.anchor.set(0, 0.5);
    label.position.set(104, h / 2);
    this.addChild(label);
    this.position.set(1824 - w, 176);
    this.visible = false;
  }
}

/** "Run over" results card: plate 900x640 centred at 960,490. */
export class GameOverCard extends Container {
  private readonly dist;
  private readonly coins;
  private readonly best;
  private readonly ribbon: Sprite;
  private readonly ribbonText;
  private readonly fill = new Graphics();
  private readonly inner = new Container();
  private shownMs = 0;
  constructor(t: Textures) {
    super();
    const shade = new Graphics();
    shade.rect(0, 0, 1920, 1080).fill({ color: 0x0b1730, alpha: 0.45 });
    this.addChild(shade);
    const card = new Container();
    card.position.set(510, 170);
    const bg = plate(t, 900, 640);
    bg.tint = 0x9fb4d8;
    card.addChild(bg);
    const pip = new Sprite(t.player_center);
    pip.anchor.set(0.5, 0.8933);
    pip.scale.set(0.42);
    pip.position.set(170, 330);
    card.addChild(pip);
    this.ribbon = new Sprite(t.hud_ribbon_new_best);
    this.ribbon.anchor.set(0.5, 0);
    this.ribbon.position.set(450, -10);
    card.addChild(this.ribbon);
    this.ribbonText = labelText("NEW BEST!", 40, 0x17325c);
    this.ribbonText.anchor.set(0.5);
    this.ribbonText.position.set(450, 34);
    card.addChild(this.ribbonText);
    const title = labelText("RUN OVER", 84);
    title.anchor.set(0.5);
    title.position.set(540, 180);
    card.addChild(title);
    [t.hud_icon_distance, t.hud_icon_coin, t.hud_icon_distance].forEach((tex, i) => {
      const ic = new Sprite(tex);
      ic.anchor.set(0.5);
      ic.scale.set(0.42);
      ic.position.set(318, 300 + i * 80);
      card.addChild(ic);
    });
    const rows: [string, number][] = [["DISTANCE", 300], ["COINS", 380], ["BEST", 460]];
    const vals = rows.map(([name, y]) => {
      const row = plate(t, 560, 64);
      row.position.set(290, y - 32);
      card.addChild(row);
      const l = labelText(name, 34);
      l.anchor.set(0, 0.5);
      l.position.set(348, y);
      card.addChild(l);
      const v = numberText("", 44, 5);
      v.anchor.set(1, 0.5);
      v.position.set(820, y);
      card.addChild(v);
      return v;
    });
    [this.dist, this.coins, this.best] = vals as [typeof vals[0], typeof vals[0], typeof vals[0]];
    const pose = new Sprite(t.hud_pose_arms_out);
    pose.anchor.set(0.5);
    pose.scale.set(0.32);
    pose.position.set(250, 560);
    card.addChild(pose);
    const hint = labelText("ARMS OUT WIDE TO GO AGAIN", 36);
    hint.anchor.set(0, 0.5);
    hint.position.set(320, 545);
    card.addChild(hint);
    const track = new Graphics();
    track.roundRect(320, 580, 530, 18, 9).fill(0xe8eef8);
    card.addChild(track, this.fill);
    this.inner = card;
    this.addChild(card);
    this.visible = false;
  }
  show(distance: number, coins: number, best: number, newBest: boolean, holdProgress: number, dtMs: number): void {
    if (!this.visible) this.shownMs = 0;
    this.visible = true;
    this.shownMs += dtMs;
    const k = Math.min(1, this.shownMs / 250);
    const e = 1 - Math.pow(1 - k, 3);
    this.inner.pivot.set(450, 320);
    this.inner.position.set(960, 490);
    this.inner.scale.set(0.8 + 0.2 * e);
    const fmt = (n: number): string => `${Math.floor(n).toLocaleString("en-US")} m`;
    this.dist.text = fmt(distance);
    this.coins.text = String(coins);
    this.best.text = fmt(best);
    this.ribbon.visible = newBest;
    this.ribbonText.visible = newBest;
    this.fill.clear();
    if (holdProgress > 0) this.fill.roundRect(320, 580, 530 * Math.min(1, holdProgress), 18, 9).fill(0x36d67a);
  }
  hide(): void {
    this.visible = false;
  }
}
