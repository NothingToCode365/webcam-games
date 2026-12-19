import { Container, Graphics, Rectangle, Sprite, type Texture } from "pixi.js";
import type { RoundPhase } from "../../game/round-flow.ts";
import { ESPRESSO, displayText } from "./renderer.ts";
import { formatRaceTime } from "./projection.ts";
import { CALIBRATION_BOX_2P_P1, CALIBRATION_BOX_2P_P2 } from "../../pose/dual-calibrator.ts";
import type { BouncyHurdles2PSummary } from "./sim2p.ts";

export type PlayerMode = "1p" | "2p";

export interface Hud2PState {
  phase: RoundPhase | null;
  mode: PlayerMode;
  elapsedSec: number;
  p1Judged: number;
  p2Judged: number;
  p1Progress01: number;
  p2Progress01: number;
  p1Ready: boolean;
  p2Ready: boolean;
  summary: BouncyHurdles2PSummary | null;
}

export interface Hud2PActions {
  setMode(m: PlayerMode): void;
  back(): void;
  playAgain(): void;
  backToHub(): void;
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
  const t = displayText(label, 34, primary ? 0xffffff : ESPRESSO, primary);
  t.anchor.set(0.5);
  view.addChild(s, t);
  return view;
}

export class BouncyHurdles2PHud {
  readonly view = new Container();
  private readonly modeToggle = new Container();
  private readonly modeButtons: { m: PlayerMode; view: Container }[] = [];
  private readonly lanes = new Container();
  private readonly p1Text: ReturnType<typeof displayText>;
  private readonly p2Text: ReturnType<typeof displayText>;
  private readonly calib = new Container();
  private readonly rings = new Graphics();
  private readonly calibLabels: ReturnType<typeof displayText>[] = [];
  private readonly results = new Container();
  private readonly top = new Container();
  private readonly timerText: ReturnType<typeof displayText>;
  private readonly resultLines: ReturnType<typeof displayText>[] = [];
  private readonly banner = displayText("", 60, 0xffd64a);

  constructor(tex: Record<string, Texture>, actions: Hud2PActions) {
    this.view.label = "bouncy-hurdles-2p-hud";

    ([["1p", "1P SOLO"], ["2p", "2P RACE"]] as [PlayerMode, string][]).forEach(([m, label], i) => {
      const b = button(m === "1p" ? tex["hub/hud_btn_primary"]! : tex["hub/hud_btn_secondary"]!, label, m === "1p");
      b.position.set(960 + (i === 0 ? -225 : 225), 765);
      b.scale.set(0.8);
      clickable(b, 440, 130, () => actions.setMode(m));
      this.modeToggle.addChild(b);
      this.modeButtons.push({ m, view: b });
    });

    const mk = (name: "hud_lane_p1" | "hud_lane_p2", x: number, tag: string) => {
      const c = new Container();
      const s = new Sprite(tex[name]!);
      s.anchor.set(0.5, 0.45);
      const t = displayText(tag + "  0/10", 38, 0xfff6e3);
      t.anchor.set(0.5);
      t.position.set(30, 6);
      c.addChild(s, t);
      c.position.set(x, 50 + 50);
      this.lanes.addChild(c);
      return t;
    };
    this.p1Text = mk("hud_lane_p1", 560, "P1");
    this.p2Text = mk("hud_lane_p2", 1360, "P2");

    // calibration boxes
    this.calib.addChild(this.rings);
    for (const [box, label] of [[CALIBRATION_BOX_2P_P1, "P1 STAND HERE"], [CALIBRATION_BOX_2P_P2, "P2 STAND HERE"]] as const) {
      const t = displayText(label, 36, 0xfff6e3);
      t.anchor.set(0.5);
      t.position.set(box.x + box.w / 2, box.y + box.h - 40);
      this.calib.addChild(t);
      this.calibLabels.push(t);
    }

    this.buildResults(tex, actions);
    // HR-4: Back button + shared race timer, matching Designer's 2P mock.
    const back = pill(tex.hud_pill_back!, "BACK", 34, 0xfff6e3, false);
    back.view.position.set(96 + 105, 54 + 48);
    back.text.position.set(18, 6);
    clickable(back.view, 210, 96, actions.back);
    const timer = pill(tex.hud_pill_timer!, "0.0s", 46, 0xfff6e3, false);
    timer.view.position.set(960, 54 + 52);
    timer.text.position.set(32, 6);
    this.timerText = timer.text;
    this.top.addChild(back.view, timer.view);
    this.view.addChild(this.top, this.modeToggle, this.lanes, this.calib, this.results);
  }

  private buildResults(tex: Record<string, Texture>, actions: Hud2PActions): void {
    const dim = new Graphics().rect(0, 0, 1920, 1080).fill({ color: 0x18120e, alpha: 0.45 });
    const panel = new Sprite(tex["hub/hud_panel_results"]!);
    panel.anchor.set(0.5);
    panel.position.set(960, 540);
    this.results.addChild(dim, panel);
    const title = displayText("RACE COMPLETE!", 60, 0xff9a3c);
    title.anchor.set(0.5);
    title.position.set(960, 245);
    this.banner.anchor.set(0.5);
    this.banner.position.set(960, 330);
    this.results.addChild(title, this.banner);
    for (let i = 0; i < 2; i++) {
      const x = i === 0 ? 720 : 1200;
      const head = displayText(i === 0 ? "P1" : "P2", 44, i === 0 ? 0xff6f61 : 0x4fb3f6);
      head.anchor.set(0.5);
      head.position.set(x, 410);
      this.results.addChild(head);
      for (let r = 0; r < 4; r++) {
        const t = displayText("", 34, ESPRESSO, false);
        t.anchor.set(0.5);
        t.position.set(x, 480 + r * 62);
        this.results.addChild(t);
        this.resultLines.push(t);
      }
    }
    const labels = ["TIME", "CLEARED", "BEST STREAK", "FIT POINTS"];
    labels.forEach((l, r) => {
      const t = displayText(l, 30, 0x6b4a33, false);
      t.anchor.set(0.5);
      t.position.set(960, 480 + r * 62);
      this.results.addChild(t);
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

  update(_dt: number, s: Hud2PState): void {
    const setup = s.phase === "calibrate" || s.phase === "countdown";
    this.modeToggle.visible = setup;
    for (const b of this.modeButtons) b.view.alpha = b.m === s.mode ? 1 : 0.5;

    const two = s.mode === "2p";
    this.top.visible = two && s.phase !== null && s.phase !== "round-over";
    this.timerText.text = formatRaceTime(s.elapsedSec);
    this.lanes.visible = two && s.phase !== null && s.phase !== "round-over";
    this.p1Text.text = "P1  " + s.p1Judged + "/10";
    this.p2Text.text = "P2  " + s.p2Judged + "/10";

    this.calib.visible = two && s.phase === "calibrate";
    if (this.calib.visible) {
      const g = this.rings;
      g.clear();
      const boxes = [CALIBRATION_BOX_2P_P1, CALIBRATION_BOX_2P_P2];
      const prog = [s.p1Progress01, s.p2Progress01];
      const ready = [s.p1Ready, s.p2Ready];
      const colors = [0xff6f61, 0x4fb3f6];
      boxes.forEach((b, i) => {
        g.roundRect(b.x, b.y, b.w, b.h, 40).stroke({ color: colors[i]!, width: 8, alpha: 0.8 });
        const cx = b.x + b.w / 2;
        const cy = b.y + 150;
        g.circle(cx, cy, 60).stroke({ color: 0xfff6e3, width: 12, alpha: 0.5 });
        if (prog[i]! > 0) g.arc(cx, cy, 60, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, prog[i]!)).stroke({ color: ready[i] ? 0x4ccb63 : 0xffd64a, width: 12 });
        this.calibLabels[i]!.text = ready[i] ? "P" + (i + 1) + " READY!" : "P" + (i + 1) + " STAND HERE";
      });
    }

    // HR-4: temporary HR-3 overlay replaced by the shared ResultsCard.
    this.results.visible = false;
    if (this.results.visible) {
      const m = s.summary;
      this.banner.text = !m ? "" : m.winner === "tie" ? "IT'S A TIE!" : m.winner === "p1" ? "P1 WINS!" : "P2 WINS!";
      const players = m ? [m.p1, m.p2] : null;
      for (let i = 0; i < 2; i++) {
        const p = players?.[i];
        const vals = p
          ? [formatRaceTime(p.finishTimeSec) + (p.crossedFinish ? "" : " *"), p.hurdlesCleared + "/10", "x" + p.bestStreak, "+" + p.fitPoints + " FP"]
          : ["-", "-", "-", "-"];
        for (let r = 0; r < 4; r++) this.resultLines[i * 4 + r]!.text = vals[r]!;
      }
    }
  }

  destroy(): void {
    this.view.destroy({ children: true });
  }
}
