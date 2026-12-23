import { Container, Graphics, Rectangle, Sprite, type Texture } from "pixi.js";
import type { RoundPhase } from "../../game/round-flow.ts";
import { ESPRESSO, displayText } from "./renderer.ts";
import { formatRaceTime } from "./projection.ts";
import type { BouncyHurdlesSummary } from "./sim.ts";
import type { Difficulty } from "./tunables.ts";

export interface HudState {
  phase: RoundPhase | null;
  elapsedSec: number;
  judged: number;
  total: number;
  score: number;
  streak: number;
  speed01: number;
  difficulty: Difficulty;
  summary: BouncyHurdlesSummary | null;
}

export interface HudActions {
  back(): void;
  playAgain(): void;
  backToHub(): void;
  setDifficulty(d: Difficulty): void;
}

function clickable(c: Container, w: number, h: number, fn: () => void): void {
  c.eventMode = "static";
  c.cursor = "pointer";
  c.hitArea = new Rectangle(-w / 2, -h / 2, w, h);
  c.on("pointertap", fn);
}

function pill(tex: Texture, label: string, size: number, fill: number, outline: boolean): { view: Container; text: ReturnType<typeof displayText> } {
  const view = new Container();
  const s = new Sprite(tex);
  s.anchor.set(0.5, 0.45);
  const text = displayText(label, size, fill, outline);
  text.anchor.set(0.5);
  text.position.set(0, 6);
  view.addChild(s, text);
  return { view, text };
}

function button(tex: Texture, label: string, primary: boolean): Container {
  const view = new Container();
  const s = new Sprite(tex);
  s.anchor.set(0.5);
  const t = displayText(label, 36, primary ? 0xffffff : ESPRESSO, primary);
  t.anchor.set(0.5);
  view.addChild(s, t);
  return view;
}

export class BouncyHurdlesHud {
  readonly view = new Container();
  private readonly top = new Container();
  private readonly timer: ReturnType<typeof pill>;
  private readonly hurdles: ReturnType<typeof pill>;
  private readonly streak: ReturnType<typeof pill>;
  private readonly scoreText = displayText("0 PTS", 30, 0xfff6e3);
  private readonly speedBar = new Container();
  private readonly speedFill = new Graphics();
  private readonly diff = new Container();
  private readonly diffPills: { d: Difficulty; view: Container }[] = [];
  private readonly results = new Container();
  private readonly lines: Record<string, ReturnType<typeof displayText>> = {};

  constructor(tex: Record<string, Texture>, actions: HudActions) {
    this.view.label = "bouncy-hurdles-hud";

    const back = pill(tex.hud_pill_back!, "BACK", 34, 0xfff6e3, false);
    back.view.position.set(96 + 105, 54 + 48);
    back.text.position.set(18, 6);
    clickable(back.view, 210, 96, actions.back);

    this.timer = pill(tex.hud_pill_timer!, "0.0s", 46, 0xfff6e3, false);
    this.timer.view.position.set(960, 54 + 52);
    this.timer.text.position.set(32, 6);

    this.hurdles = pill(tex.hud_pill_hurdles!, "0 / 10", 42, ESPRESSO, false);
    this.hurdles.view.position.set(1824 - 140, 54 + 48);

    this.streak = pill(tex.hud_pill_hurdles!, "x0", 40, ESPRESSO, false);
    this.streak.view.position.set(1824 - 140, 54 + 48 + 110);
    this.streak.view.scale.set(0.8);

    this.scoreText.anchor.set(1, 0.5);
    this.scoreText.position.set(1824, 54 + 48 + 180);

    // cadence / speed bar, left side under Back
    const bg = new Graphics().roundRect(0, 0, 260, 34, 17).fill({ color: 0x2d1b10, alpha: 0.6 });
    const label = displayText("SPEED", 26, 0xfff6e3);
    label.anchor.set(0, 0.5);
    label.position.set(0, -24);
    this.speedBar.addChild(bg, this.speedFill, label);
    this.speedBar.position.set(100, 190);

    this.top.addChild(back.view, this.timer.view, this.hurdles.view, this.streak.view, this.scoreText, this.speedBar);

    const labels: [Difficulty, string][] = [
      ["toddler_easy", "TODDLER EASY"],
      ["family_standard", "FAMILY STANDARD"],
    ];
    labels.forEach(([d, text], i) => {
      const p = pill(d === "toddler_easy" ? tex["hub/hud_btn_primary"]! : tex["hub/hud_btn_secondary"]!, text, 34, d === "toddler_easy" ? 0xffffff : ESPRESSO, d === "toddler_easy");
      p.view.position.set(960 + (i === 0 ? -225 : 225), 960);
      p.view.scale.set(0.95);
      clickable(p.view, 420, 124, () => actions.setDifficulty(d));
      this.diff.addChild(p.view);
      this.diffPills.push({ d, view: p.view });
    });
    const hint = displayText("Pick a difficulty", 30, 0xfff6e3);
    hint.anchor.set(0.5);
    hint.position.set(960, 880);
    this.diff.addChild(hint);

    this.buildResults(tex, actions);
    this.view.addChild(this.top, this.diff, this.results);
  }

  private buildResults(tex: Record<string, Texture>, actions: HudActions): void {
    const dim = new Graphics().rect(0, 0, 1920, 1080).fill({ color: 0x18120e, alpha: 0.45 });
    const panel = new Sprite(tex["hub/hud_panel_results"]!);
    panel.anchor.set(0.5);
    panel.position.set(960, 540);
    this.results.addChild(dim, panel);
    const title = displayText("RACE COMPLETE!", 64, 0xff9a3c);
    title.anchor.set(0.5);
    title.position.set(960, 250);
    this.results.addChild(title);
    const rows: [string, string][] = [
      ["time", "FINISH TIME"],
      ["cleared", "HURDLES CLEARED"],
      ["gold", "GOLD CLEARED"],
      ["streak", "BEST STREAK"],
      ["fp", "FIT POINTS"],
    ];
    rows.forEach(([key, label], i) => {
      const y = 360 + i * 82;
      const l = displayText(label, 36, ESPRESSO, false);
      l.anchor.set(0, 0.5);
      l.position.set(640, y);
      const v = displayText("", 44, 0xc9531f, false);
      v.anchor.set(1, 0.5);
      v.position.set(1280, y);
      this.lines[key] = v;
      this.results.addChild(l, v);
    });
    const again = button(tex["hub/hud_btn_primary"]!, "PLAY AGAIN", true);
    again.position.set(960 - 230, 880);
    again.scale.set(0.85);
    clickable(again, 440, 130, actions.playAgain);
    const hub = button(tex["hub/hud_btn_secondary"]!, "BACK TO HUB", false);
    hub.position.set(960 + 230, 880);
    hub.scale.set(0.85);
    clickable(hub, 440, 130, actions.backToHub);
    this.results.addChild(again, hub);
  }

  update(_dtMs: number, s: HudState): void {
    this.top.visible = s.phase !== null && s.phase !== "round-over";
    this.timer.text.text = formatRaceTime(s.elapsedSec);
    this.hurdles.text.text = s.judged + " / " + s.total;
    this.streak.text.text = "x" + s.streak;
    this.scoreText.text = s.score + " PTS";
    this.speedFill.clear();
    const w = Math.max(0, Math.min(1, s.speed01)) * 252;
    if (w > 4) this.speedFill.roundRect(4, 4, w, 26, 13).fill({ color: 0x5fd6a6 });
    this.diff.visible = s.phase === "calibrate" || s.phase === "countdown";
    for (const p of this.diffPills) p.view.alpha = p.d === s.difficulty ? 1 : 0.55;

    // HR-4: temporary HR-2 overlay replaced by the shared ResultsCard.
    this.results.visible = false;
    void s.summary;
    if (this.results.visible) {
      const m = s.summary;
      this.lines.time!.text = m ? formatRaceTime(m.finishTimeSec) : "-";
      this.lines.cleared!.text = (m?.hurdlesCleared ?? 0) + "/10";
      this.lines.gold!.text = String(m?.goldCleared ?? 0);
      this.lines.streak!.text = "x" + (m?.bestStreak ?? 0);
      this.lines.fp!.text = "+" + (m?.fitPoints ?? 0) + " FP";
      if (m && !m.completed) this.lines.time!.text = formatRaceTime(m.finishTimeSec) + " (time up)";
    }
  }

  destroy(): void {
    this.view.destroy({ children: true });
  }
}
