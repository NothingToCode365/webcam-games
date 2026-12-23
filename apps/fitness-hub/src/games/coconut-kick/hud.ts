import { Container, Graphics, Rectangle, Sprite, type Texture } from "pixi.js";
import type { RoundPhase } from "../../game/round-flow.ts";
import { ESPRESSO, displayText } from "./renderer.ts";
import type { CoconutKickState, CoconutKickSummary } from "./sim.ts";
import { TUNABLES, type Difficulty } from "./tunables.ts";
import { formatCountdown, streakBadge } from "./projection.ts";

export interface KickHudState {
  phase: RoundPhase | null;
  state: CoconutKickState | null;
  difficulty: Difficulty;
  summary: CoconutKickSummary | null;
}

export interface KickHudActions {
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

function button(tex: Texture, label: string, primary: boolean): Container {
  const view = new Container();
  const s = new Sprite(tex);
  s.anchor.set(0.5);
  const t = displayText(label, 34, primary ? 0xffffff : ESPRESSO, primary);
  t.anchor.set(0.5);
  view.addChild(s, t);
  return view;
}

/** Coconut Kick HUD: back, countdown timer, combo badge, score pill, setup difficulty toggle, temporary summary. */
export class CoconutKickHud {
  readonly view = new Container();
  private readonly tex: Record<string, Texture>;
  private readonly top = new Container();
  private readonly timerPill = new Container();
  private readonly timerText: ReturnType<typeof displayText>;
  private readonly combo = new Container();
  private readonly comboText: ReturnType<typeof displayText>;
  private readonly scoreText: ReturnType<typeof displayText>;
  private readonly setup = new Container();
  private readonly diffButtons: { d: Difficulty; view: Container }[] = [];
  private readonly results = new Container();
  private readonly resultLines: Record<string, ReturnType<typeof displayText>> = {};
  private timeMs = 0;

  constructor(tex: Record<string, Texture>, actions: KickHudActions) {
    this.tex = tex;
    this.view.label = "coconut-kick-hud";

    const back = new Container();
    const bs = new Sprite(tex.hud_pill_back!);
    bs.anchor.set(0.5, 0.45);
    const bt = displayText("BACK", 34, 0xfff6e3);
    bt.anchor.set(0.5);
    bt.position.set(18, 6);
    back.addChild(bs, bt);
    back.position.set(96 + 105, 54 + 48);
    back.scale.set(0.86);
    clickable(back, 220, 96, actions.back);

    const tp = new Sprite(tex.hud_pill_timer!);
    tp.anchor.set(0.5);
    this.timerText = displayText("1:00", 44, 0xfff6e3);
    this.timerText.anchor.set(0.5);
    this.timerText.position.set(30, 0);
    this.timerPill.addChild(tp, this.timerText);
    this.timerPill.position.set(312 + 150, 56 + 52);

    const cp = new Sprite(tex.hud_pill_combo_kick!);
    cp.anchor.set(0.5);
    this.comboText = displayText("x1", 40, 0xffffff);
    this.comboText.anchor.set(0.5);
    this.comboText.position.set(40, 0);
    this.combo.addChild(cp, this.comboText);
    this.combo.position.set(1252 + 125, 60 + 42);

    const sp = new Sprite(tex.hud_pill_score_kick!);
    sp.anchor.set(0.5);
    this.scoreText = displayText("0", 46, ESPRESSO, false);
    this.scoreText.anchor.set(0.5);
    this.scoreText.position.set(40, 0);
    const score = new Container();
    score.addChild(sp, this.scoreText);
    score.position.set(1524 + 150, 56 + 46);

    this.top.addChild(back, this.timerPill, this.combo, score);

    ([["toddler_easy", "TODDLER EASY"], ["family_standard", "FAMILY STANDARD"]] as [Difficulty, string][]).forEach(([d, text], i) => {
      const b = button(d === "toddler_easy" ? tex["hub/hud_btn_primary"]! : tex["hub/hud_btn_secondary"]!, text, d === "toddler_easy");
      b.position.set(960 + (i === 0 ? -250 : 250), 880);
      b.scale.set(0.9);
      clickable(b, 440, 130, () => actions.setDifficulty(d));
      this.setup.addChild(b);
      this.diffButtons.push({ d, view: b });
    });
    const hint = displayText("Kick the coconuts!   Space / Up: centre   Left / A: left   Right / D: right", 30, 0xfff6e3);
    hint.anchor.set(0.5);
    hint.position.set(960, 770);
    this.setup.addChild(hint);

    this.buildResults(actions);
    this.view.addChild(this.top, this.setup, this.results);
  }

  private buildResults(actions: KickHudActions): void {
    const dim = new Graphics().rect(0, 0, 1920, 1080).fill({ color: 0x18120e, alpha: 0.45 });
    const panel = new Sprite(this.tex["hub/hud_panel_results"]!);
    panel.anchor.set(0.5);
    panel.position.set(960, 540);
    this.results.addChild(dim, panel);
    const title = displayText("TIME'S UP!", 60, 0xff9a3c);
    title.anchor.set(0.5);
    title.position.set(960, 245);
    this.results.addChild(title);
    const rows: [string, string][] = [
      ["score", "SCORE"],
      ["landed", "KICKS LANDED"],
      ["golden", "GOLDEN HITS"],
      ["streak", "BEST STREAK"],
      ["fp", "FIT POINTS"],
    ];
    rows.forEach(([k, label], i) => {
      const y = 340 + i * 86;
      const l = displayText(label, 34, 0x6b4a33, false);
      l.anchor.set(0, 0.5);
      l.position.set(600, y);
      const v = displayText("", 44, ESPRESSO, false);
      v.anchor.set(1, 0.5);
      v.position.set(1320, y);
      this.results.addChild(l, v);
      this.resultLines[k] = v;
    });
    const again = button(this.tex["hub/hud_btn_primary"]!, "PLAY AGAIN", true);
    again.position.set(960 - 230, 880);
    again.scale.set(0.85);
    clickable(again, 440, 130, actions.playAgain);
    const hub = button(this.tex["hub/hud_btn_secondary"]!, "BACK TO HUB", false);
    hub.position.set(960 + 230, 880);
    hub.scale.set(0.85);
    clickable(hub, 440, 130, actions.backToHub);
    this.results.addChild(again, hub);
  }

  update(dtMs: number, s: KickHudState): void {
    this.timeMs += dtMs;
    const over = s.phase === "round-over";
    this.top.visible = s.phase !== null && !over;
    this.setup.visible = s.phase === "calibrate" || s.phase === "countdown";
    for (const b of this.diffButtons) b.view.alpha = b.d === s.difficulty ? 1 : 0.55;
    // KB-3: the temporary KB-2 summary is replaced by the shared ResultsCard in module.ts.
    this.results.visible = false;
    void over;

    const st = s.state;
    const remaining = st ? st.remainingSec : TUNABLES.roundDurationS;
    this.timerText.text = formatCountdown(remaining);
    const finale = !!st?.finale && !over;
    this.timerText.style.fill = finale ? 0xffd93b : 0xfff6e3;
    const pulse = finale ? 1 + 0.08 * Math.sin(this.timeMs / 120) : 1;
    this.timerPill.scale.set(pulse);

    const streak = st?.streak ?? 0;
    const badge = streakBadge(streak, TUNABLES.scoring.comboThresholds);
    this.combo.visible = streak >= 2;
    this.comboText.text = badge || "x1";
    this.scoreText.text = String(st?.score ?? 0);

    if (over) {
      const m = s.summary;
      this.resultLines.score!.text = m ? String(m.score) : "-";
      this.resultLines.landed!.text = m ? m.kicksLanded + " / " + m.kicksAttempted : "-";
      this.resultLines.golden!.text = m ? String(m.goldenHits) : "-";
      this.resultLines.streak!.text = m ? String(m.bestStreak) : "-";
      this.resultLines.fp!.text = m ? "+" + m.fitPoints + " FP" : "-";
    }
  }

  destroy(): void {
    this.view.destroy({ children: true });
  }
}
