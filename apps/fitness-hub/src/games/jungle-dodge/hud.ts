import { Container, Rectangle, Sprite, type Texture } from "pixi.js";
import type { RoundPhase } from "../../game/round-flow.ts";
import { ESPRESSO, displayText } from "./renderer.ts";
import type { JungleDodgeSummary } from "./sim.ts";
import type { Difficulty } from "./tunables.ts";
import { formatClock } from "./projection.ts";

export interface HudState {
  phase: RoundPhase | null;
  remainingMs: number;
  cleared: number;
  score: number;
  streak: number;
  difficulty: Difficulty;
  summary: JungleDodgeSummary | null;
}

export interface HudActions {
  back(): void;
  playAgain(): void;
  setDifficulty(d: Difficulty): void;
  streakFlare(): void;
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

/** Chrome HUD: top pills, difficulty toggle, round-over summary card. */
export class JungleDodgeHud {
  readonly view = new Container();
  private readonly top = new Container();
  private readonly back: ReturnType<typeof pill>;
  private readonly timer: ReturnType<typeof pill>;
  private readonly dodges: ReturnType<typeof pill>;
  private readonly streak: ReturnType<typeof pill>;
  private readonly flame = new Sprite();
  private readonly scoreText = displayText("0", 30, 0xfff6e3);
  private readonly diff = new Container();
  private readonly diffPills: { d: Difficulty; view: Container; bg: Sprite }[] = [];
  private flareMs = 0;

  constructor(tex: Record<string, Texture>, actions: HudActions) {
    this.view.label = "jungle-dodge-hud";
    const jd = (n: string) => "./assets/jungle-dodge/" + n; void jd;

    this.back = pill(tex.hud_pill_back!, "BACK", 34, 0xfff6e3, false);
    this.back.view.position.set(96 + 105, 56 + 43);
    this.back.text.position.set(18, 6);
    clickable(this.back.view, 210, 96, actions.back);

    this.timer = pill(tex.hud_pill_timer!, "1:00", 46, 0xfff6e3, false);
    this.timer.view.position.set(960, 54 + 47);
    this.timer.text.position.set(32, 6);

    this.dodges = pill(tex.hud_pill_dodges!, "0", 48, ESPRESSO, false);
    // streak badge right edge 1824
    this.streak = pill(tex.hud_pill_streak!, "x0", 46, 0xfff6e3, false);
    this.streak.view.position.set(1824 - 130, 54 + 47);
    this.streak.text.position.set(30, 6);
    this.dodges.view.position.set(1824 - 260 - 20 - 170, 54 + 47);
    this.dodges.text.position.set(30, 6);
    this.scoreText.anchor.set(0.5);
    this.scoreText.position.set(this.dodges.view.x, 54 + 104 + 22);
    this.scoreText.style.fontSize = 30;

    this.flame.texture = tex.fx_streak_flame!;
    this.flame.anchor.set(0.5);
    this.flame.scale.set(0.26);
    this.flame.position.set(-78, 4);
    this.streak.view.addChild(this.flame);

    this.scoreText.visible = false;
    this.top.addChild(this.back.view, this.timer.view, this.dodges.view, this.streak.view);

    // Difficulty toggle (calibrate / countdown only)
    const labels: [Difficulty, string][] = [
      ["toddler_easy", "TODDLER EASY"],
      ["family_standard", "FAMILY STANDARD"],
    ];
    labels.forEach(([d, label], i) => {
      const p = pill(d === "toddler_easy" ? tex["hub/hud_btn_primary"]! : tex["hub/hud_btn_secondary"]!, label, 34, d === "toddler_easy" ? 0xffffff : ESPRESSO, d === "toddler_easy");
      p.view.position.set(960 + (i === 0 ? -225 : 225), 960);
      p.view.scale.set(0.95);
      clickable(p.view, 420, 124, () => actions.setDifficulty(d));
      this.diff.addChild(p.view);
      this.diffPills.push({ d, view: p.view, bg: p.view.children[0] as Sprite });
    });
    const hint = displayText("Pick a difficulty", 30, 0xfff6e3);
    hint.anchor.set(0.5);
    hint.position.set(960, 880);
    this.diff.addChild(hint);

    // The round-over card is the shared ResultsCard (OC-3), owned by the module.
    void actions;
    this.view.addChild(this.top, this.diff);
  }

  flare(): void {
    this.flareMs = 600;
  }

  update(dtMs: number, s: HudState): void {
    const inRound = s.phase !== null;
    this.top.visible = inRound && s.phase !== "round-over";
    this.timer.text.text = formatClock(s.remainingMs);
    this.dodges.text.text = String(s.cleared);
    this.streak.text.text = "x" + s.streak;
    this.scoreText.text = s.score + " PTS";
    this.diff.visible = s.phase === "calibrate" || s.phase === "countdown";
    for (const p of this.diffPills) p.view.alpha = p.d === s.difficulty ? 1 : 0.55;

    if (this.flareMs > 0) {
      this.flareMs = Math.max(0, this.flareMs - dtMs);
      const k = this.flareMs / 600;
      this.flame.scale.set(0.26 * (1 + 0.6 * Math.sin((1 - k) * Math.PI)));
    } else {
      this.flame.scale.set(0.26);
    }


  }

  destroy(): void {
    this.view.destroy({ children: true });
  }
}
