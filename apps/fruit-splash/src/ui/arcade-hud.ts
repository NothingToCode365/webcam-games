import { Container, Graphics, Sprite } from "pixi.js";
import tunables from "../../public-tunables/gameplay-tunables.json" with { type: "json" };
import { tex } from "../render/assets.ts";
import { INK, label } from "./theme.ts";
import { WaveHoldButton, rectContains, type HoverPoint, type Rect } from "./wave-hold.ts";

const A = tunables.modes.arcade_60s;
export const TIMER_COLORS = {
  normal: Number.parseInt(A.timer_ring_colors.normal.slice(1), 16),
  warning: Number.parseInt(A.timer_ring_colors.warning_15s.slice(1), 16),
  urgent: Number.parseInt(A.timer_ring_colors.urgent_5s.slice(1), 16),
};
export const WARNING_TICK_LAST_S: number = A.warning_tick_last_s;

/** Ring colour from whole seconds remaining: green, amber at <= 15 s, red at <= 5 s. */
export function timerColor(secondsLeft: number): number {
  if (secondsLeft <= 5) return TIMER_COLORS.urgent;
  if (secondsLeft <= 15) return TIMER_COLORS.warning;
  return TIMER_COLORS.normal;
}

export function secondsLeft(remainingMs: number): number {
  return Math.max(0, Math.ceil(remainingMs / 1000));
}

/** Tracks whole-second changes and says when a warning tick should play. */
export class TickTracker {
  private last: number | null = null;
  /** Call each frame with whole seconds left. True once per new second within the last N seconds (not at 0). */
  update(seconds: number): boolean {
    const prev = this.last;
    this.last = seconds;
    if (prev === null || seconds === prev) return false;
    return seconds <= WARNING_TICK_LAST_S && seconds >= 1 && seconds < prev;
  }
  reset(): void {
    this.last = null;
  }
}

export const ARCADE_MENU_RECT: Rect = { x: 1780 - 90, y: 86 - 39, w: 180, h: 78 };

/** 60s Arcade HUD: score/best pill, countdown ring, MENU pill. */
export class ArcadeHud {
  readonly view = new Container();
  readonly menuHold = new WaveHoldButton("menu", ARCADE_MENU_RECT);
  readonly ticks = new TickTracker();
  private score: ReturnType<typeof label>;
  private best: ReturnType<typeof label>;
  private timer: ReturnType<typeof label>;
  private ring = new Graphics();
  private menuRing = new Graphics();

  constructor() {
    const v = this.view;
    v.label = "arcade-hud";
    const pill = new Sprite(tex("hud_pill_score"));
    pill.anchor.set(0.5);
    pill.scale.set(1.08);
    pill.position.set(232, 92);
    v.addChild(pill);
    v.addChild(new Graphics().rect(234, 56, 4, 70).fill(0xd6c6a5));
    const sl = label("SCORE", { font: "label", size: 22, fill: 0x8a6c4e });
    sl.position.set(130, 68);
    const bl = label("BEST", { font: "label", size: 22, fill: 0x8a6c4e });
    bl.position.set(322, 68);
    this.score = label("0", { size: 52, fill: INK });
    this.score.position.set(130, 106);
    this.best = label("0", { size: 52, fill: 0xe07212 });
    this.best.position.set(322, 106);
    v.addChild(sl, bl, this.score, this.best);

    const ringBg = new Sprite(tex("hud_timer_ring_bg"));
    ringBg.anchor.set(0.5);
    ringBg.position.set(960, 96);
    v.addChild(ringBg, this.ring);
    this.timer = label("60", { size: 58, fill: INK });
    this.timer.position.set(960, 94);
    v.addChild(this.timer);

    const back = new Sprite(tex("hud_pill_back"));
    back.anchor.set(0.5);
    back.position.set(1780, 86);
    v.addChild(back);
    const menu = label("MENU", { font: "label", size: 30, fill: INK });
    menu.position.set(1802, 84);
    v.addChild(menu, this.menuRing);

  }



  setScores(score: number, best: number): void {
    this.score.text = String(score);
    this.best.text = String(best);
  }

  /** Updates ring and number. Returns true when a warning tick should play. */
  setTime(remainingMs: number, durationMs: number): boolean {
    const secs = secondsLeft(remainingMs);
    this.timer.text = String(secs);
    const frac = Math.max(0, Math.min(1, remainingMs / durationMs));
    this.ring.clear();
    if (frac > 0) {
      this.ring
        .arc(960, 96, 62, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac)
        .stroke({ color: timerColor(secs), width: 12, cap: "round" });
    }
    return this.ticks.update(secs);
  }

  updateMenu(dtMs: number, points: readonly HoverPoint[]): boolean {
    const done = this.menuHold.update(dtMs, points);
    this.menuRing.clear();
    const p = this.menuHold.progress;
    if (p > 0) {
      this.menuRing.arc(1780, 86, 50, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * p).stroke({ color: 0x43c653, width: 8, cap: "round" });
    }
    return done;
  }

  hitMenu(x: number, y: number): boolean {
    return rectContains(ARCADE_MENU_RECT, x, y);
  }
}
