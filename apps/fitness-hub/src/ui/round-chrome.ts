import { Container, Graphics, Text, TextStyle } from "pixi.js";
import { DESIGN_HEIGHT, DESIGN_WIDTH } from "../stage/layout.ts";
import type { CountdownStep, RoundPhase } from "../game/round-flow.ts";

/** Placeholder chrome colours from the Designer's hub style guide (espresso scrim, cream text). */
const ESPRESSO = 0x18120e;
const INK = 0x2d1b10;
const CREAM = 0xfff6e3;
const FONT = "system-ui, -apple-system, Segoe UI, Roboto, sans-serif";

function label(text: string, size: number, fill = CREAM, stroke = 0): Text {
  const t = new Text({
    text,
    style: new TextStyle({
      fontFamily: FONT,
      fontSize: size,
      fontWeight: "800",
      fill,
      align: "center",
      ...(stroke ? { stroke: { color: INK, width: stroke } } : {}),
    }),
  });
  t.anchor.set(0.5);
  return t;
}

export interface RoundChromeState {
  phase: RoundPhase | null;
  countdownStep: CountdownStep | null;
  /** Show the sound unlock prompt. */
  soundPrompt: boolean;
  muted: boolean;
}

/**
 * Shared overlays in layers.chrome: 3-2-1-GO! countdown, pause card, sound prompt, mute badge.
 * layers.ar and layers.view stay unobstructed otherwise. Placeholder styling until the Designer's kit is wired.
 */
export class RoundChrome {
  readonly view = new Container();
  private readonly countdown = new Container();
  private readonly countdownText: Text;
  private readonly pause = new Container();
  private readonly prompt = new Container();
  private readonly muteBadge: Text;

  constructor() {
    this.view.label = "round-chrome";
    this.view.eventMode = "none";

    // Countdown: espresso scrim disc r=210 at (960, 480), numeral 260 px (ui-tunables countdown).
    const disc = new Graphics().circle(0, 0, 210).fill({ color: ESPRESSO, alpha: 0.72 }).stroke({ width: 6, color: CREAM, alpha: 0.9 });
    this.countdownText = label("3", 260, CREAM, 16);
    this.countdown.addChild(disc, this.countdownText);
    this.countdown.position.set(960, 480);

    // Pause card
    const pauseDim = new Graphics().rect(0, 0, DESIGN_WIDTH, DESIGN_HEIGHT).fill({ color: ESPRESSO, alpha: 0.55 });
    const card = new Graphics().roundRect(-480, -200, 960, 400, 40).fill({ color: ESPRESSO, alpha: 0.72 }).stroke({ width: 6, color: CREAM });
    card.position.set(DESIGN_WIDTH / 2, DESIGN_HEIGHT / 2);
    const pTitle = label("Paused", 110, CREAM, 10);
    pTitle.position.set(DESIGN_WIDTH / 2, DESIGN_HEIGHT / 2 - 90);
    const pHint = label("Arms out to resume", 48);
    pHint.position.set(DESIGN_WIDTH / 2, DESIGN_HEIGHT / 2 + 30);
    const pExit = label("Hands up to pause during play   ·   Hands up or Esc to exit   ·   Enter resumes", 34);
    pExit.position.set(DESIGN_WIDTH / 2, DESIGN_HEIGHT / 2 + 110);
    this.pause.addChild(pauseDim, card, pTitle, pHint, pExit);

    // Sound prompt pill, bottom centre inside action safe.
    const pill = new Graphics().roundRect(-330, -40, 660, 80, 40).fill({ color: 0xfffaf0, alpha: 0.92 }).stroke({ width: 6, color: INK });
    const pText = label("Wave hands or press OK for sound", 34, INK);
    this.prompt.addChild(pill, pText);
    this.prompt.position.set(DESIGN_WIDTH / 2, DESIGN_HEIGHT - 94);

    this.muteBadge = label("Muted (M)", 28, CREAM, 5);
    this.muteBadge.anchor.set(1, 0);
    this.muteBadge.position.set(DESIGN_WIDTH - 100, 60);

    this.view.addChild(this.countdown, this.pause, this.prompt, this.muteBadge);
    this.update({ phase: null, countdownStep: null, soundPrompt: false, muted: false });
  }

  update(s: RoundChromeState): void {
    this.countdown.visible = s.phase === "countdown" && s.countdownStep !== null;
    if (s.countdownStep) {
      this.countdownText.text = s.countdownStep;
      this.countdownText.style.fontSize = s.countdownStep === "GO!" ? 170 : 260;
    }
    this.pause.visible = s.phase === "paused";
    this.prompt.visible = s.soundPrompt;
    this.muteBadge.visible = s.muted;
  }
}
