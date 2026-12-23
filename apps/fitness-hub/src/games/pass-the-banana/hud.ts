import { Container, Graphics, Rectangle, Sprite, type Texture } from "pixi.js";
import type { RoundPhase } from "../../game/round-flow.ts";
import { ESPRESSO, displayText } from "./renderer.ts";
import type { PassTheBananaSummary, RelayState } from "./sim.ts";
import { RELAY_SLOTS, TUNABLES, type Difficulty, type RelaySlot } from "./tunables.ts";
import { SLOT_COLORS, slotLabel } from "./slots.ts";

export interface RelayHudState {
  phase: RoundPhase | null;
  state: RelayState | null;
  playerCount: number;
  slots: RelaySlot[];
  legSplitsSec: number[];
  currentLegElapsedSec: number;
  difficulty: Difficulty;
  speed01: number;
  summary: PassTheBananaSummary | null;
  calib: { p1: number; p2: number } | null;
}

export interface RelayHudActions {
  back(): void;
  playAgain(): void;
  backToHub(): void;
  setDifficulty(d: Difficulty): void;
  setPlayerCount(n: number): void;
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

export function formatSplit(sec: number): string {
  return sec.toFixed(2) + "s";
}

interface SlotView {
  root: Container;
  bg: Sprite;
  dot: Graphics;
  tag: ReturnType<typeof displayText>;
  value: ReturnType<typeof displayText>;
  badge: ReturnType<typeof displayText>;
}

/** Pass the Banana HUD: split-timer relay bar, banana leg meter, speed bar, setup toggles, temporary summary. */
export class PassTheBananaHud {
  readonly view = new Container();
  private readonly tex: Record<string, Texture>;
  private readonly top = new Container();
  private readonly timerText: ReturnType<typeof displayText>;
  private readonly slotsLayer = new Container();
  private readonly slots: SlotView[] = [];
  private readonly meter = new Container();
  private readonly meterFill = new Sprite();
  private readonly meterMask = new Graphics();
  private readonly meterText: ReturnType<typeof displayText>;
  private readonly meterLeg: ReturnType<typeof displayText>;
  private readonly speedFill = new Graphics();
  private readonly speedBar = new Container();
  private readonly setup = new Container();
  private readonly diffButtons: { d: Difficulty; view: Container }[] = [];
  private readonly countButtons: { n: number; view: Container }[] = [];
  private readonly calib = new Container();
  private readonly results = new Container();
  private readonly resultLines: Record<string, ReturnType<typeof displayText>> = {};

  constructor(tex: Record<string, Texture>, actions: RelayHudActions) {
    this.tex = tex;
    this.view.label = "pass-the-banana-hud";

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

    const timerBg = new Graphics().roundRect(-90, -34, 180, 68, 34).fill({ color: 0x18120e, alpha: 0.74 }).stroke({ width: 5, color: 0xfff6e3 });
    this.timerText = displayText("0.00s", 36, 0xfff6e3);
    this.timerText.anchor.set(0.5);
    const timer = new Container();
    timer.addChild(timerBg, this.timerText);
    timer.position.set(120, 190);
    this.top.addChild(back, timer);

    for (let i = 0; i < 4; i++) {
      const root = new Container();
      const bg = new Sprite(tex.hud_relay_slot_waiting!);
      const dot = new Graphics();
      const tag = displayText("P" + (i + 1), 34, 0xffffff);
      tag.anchor.set(0.5);
      const value = displayText("WAIT", 40, 0xfff6e3);
      value.anchor.set(0.5);
      const badge = displayText("", 22, 0xffffff);
      badge.anchor.set(0.5);
      root.addChild(bg, dot, tag, value, badge);
      this.slotsLayer.addChild(root);
      this.slots.push({ root, bg, dot, tag, value, badge });
    }
    this.top.addChild(this.slotsLayer);

    const mbg = new Sprite(tex.hud_meter_leg_bg!);
    this.meterFill.texture = tex.hud_meter_leg_fill!;
    this.meterFill.position.set(105, 30);
    this.meterMask.rect(105, 0, 830, 110).fill(0xffffff);
    this.meterFill.mask = this.meterMask;
    this.meterText = displayText("0m / 100m", 36, 0xffffff);
    this.meterText.anchor.set(0.5);
    this.meterText.position.set(520, 55);
    this.meterLeg = displayText("LEG 1 / 2", 30, 0xfff6e3);
    this.meterLeg.anchor.set(0.5);
    this.meterLeg.position.set(520, 128);
    this.meter.addChild(mbg, this.meterFill, this.meterMask, this.meterText, this.meterLeg);
    this.meter.position.set(960 - 520, 194 - 55 + 0);
    this.top.addChild(this.meter);

    const sbg = new Graphics().roundRect(0, 0, 260, 34, 17).fill({ color: 0x2d1b10, alpha: 0.6 });
    const sl = displayText("SPEED", 26, 0xfff6e3);
    sl.anchor.set(0, 0.5);
    sl.position.set(0, -24);
    this.speedBar.addChild(sbg, this.speedFill, sl);
    this.speedBar.position.set(100, 300);
    this.top.addChild(this.speedBar);

    // setup toggles
    ([['toddler_easy', 'TODDLER EASY'], ['family_standard', 'FAMILY STANDARD']] as [Difficulty, string][]).forEach(([d, text], i) => {
      const b = button(d === 'toddler_easy' ? tex['hub/hud_btn_primary']! : tex['hub/hud_btn_secondary']!, text, d === 'toddler_easy');
      b.position.set(960 + (i === 0 ? -225 : 225), 960);
      b.scale.set(0.9);
      clickable(b, 440, 130, () => actions.setDifficulty(d));
      this.setup.addChild(b);
      this.diffButtons.push({ d, view: b });
    });
    [1, 2, 3, 4].forEach((n, i) => {
      const b = button(tex['hub/hud_btn_secondary']!, n + 'P', false);
      b.position.set(960 + (i - 1.5) * 250, 790);
      b.scale.set(0.55);
      clickable(b, 440, 130, () => actions.setPlayerCount(n));
      this.setup.addChild(b);
      this.countButtons.push({ n, view: b });
    });
    const hint = displayText('Pick players & difficulty', 30, 0xfff6e3);
    hint.anchor.set(0.5);
    hint.position.set(960, 880);
    this.setup.addChild(hint);

    this.view.addChild(this.top, this.setup, this.calib, this.results);
    this.buildResults(actions);
  }

  private buildResults(actions: RelayHudActions): void {
    const dim = new Graphics().rect(0, 0, 1920, 1080).fill({ color: 0x18120e, alpha: 0.45 });
    const panel = new Sprite(this.tex['hub/hud_panel_results']!);
    panel.anchor.set(0.5);
    panel.position.set(960, 540);
    this.results.addChild(dim, panel);
    const title = displayText('RELAY COMPLETE!', 60, 0xff9a3c);
    title.anchor.set(0.5);
    title.position.set(960, 245);
    this.results.addChild(title);
    const rows: [string, string][] = [
      ['time', 'TOTAL TIME'],
      ['legs', 'LEGS COMPLETED'],
      ['handoffs', 'SMOOTH HANDOFFS'],
      ['fp', 'FIT POINTS'],
    ];
    rows.forEach(([k, label], i) => {
      const y = 360 + i * 100;
      const l = displayText(label, 36, 0x6b4a33, false);
      l.anchor.set(0, 0.5);
      l.position.set(600, y);
      const v = displayText('', 48, ESPRESSO, false);
      v.anchor.set(1, 0.5);
      v.position.set(1320, y);
      this.results.addChild(l, v);
      this.resultLines[k] = v;
    });
    const again = button(this.tex['hub/hud_btn_primary']!, 'PLAY AGAIN', true);
    again.position.set(960 - 230, 880);
    again.scale.set(0.85);
    clickable(again, 440, 130, actions.playAgain);
    const hub = button(this.tex['hub/hud_btn_secondary']!, 'BACK TO HUB', false);
    hub.position.set(960 + 230, 880);
    hub.scale.set(0.85);
    clickable(hub, 440, 130, actions.backToHub);
    this.results.addChild(again, hub);
  }

  update(_dt: number, s: RelayHudState): void {
    const over = s.phase === 'round-over';
    this.top.visible = s.phase !== null && !over;
    this.setup.visible = s.phase === 'calibrate' || s.phase === 'countdown';
    for (const b of this.diffButtons) b.view.alpha = b.d === s.difficulty ? 1 : 0.5;
    for (const b of this.countButtons) b.view.alpha = b.n === s.playerCount ? 1 : 0.8;
    // RL-3: the temporary RL-2 summary is replaced by the shared ResultsCard in module.ts.
    this.results.visible = false;
    void over;

    const st = s.state;
    const pc = s.playerCount;
    const slots = s.slots.length ? s.slots : RELAY_SLOTS.slice(0, pc);
    const n = slots.length;
    const w = 340, gap = 22;
    const totalW = n * w + (n - 1) * gap;
    const x0 = 1053 - totalW / 2;
    const legIdx = st ? st.leg - 1 : 0;
    this.slots.forEach((sv, i) => {
      sv.root.visible = i < n;
      if (i >= n) return;
      const slot = slots[i]!;
      sv.root.position.set(x0 + i * (w + gap), 54);
      sv.dot.clear();
      const activeLegForSlot = st ? (st.phase === 'handoff' ? legIdx + 1 : legIdx) : 0;
      const slotLegIndex = (() => {
        // which leg this slot runs (solo alternates)
        for (let l = 0; l < (st?.totalLegs ?? n); l++) if (slots[l % n] === slot) return l;
        return 0;
      })();
      let kind: 'done' | 'active' | 'waiting' = 'waiting';
      if (st) {
        if (slotLegIndex < legIdx || (st.phase === 'handoff' && slotLegIndex === legIdx) || st.phase === 'finished') kind = slotLegIndex <= legIdx ? 'done' : 'waiting';
        if (st.phase === 'leg' && slotLegIndex === legIdx) kind = 'active';
        if (st.phase === 'handoff' && slotLegIndex === legIdx + 1) kind = 'active';
      }
      void activeLegForSlot;
      sv.bg.texture = this.tex[kind === 'active' ? 'hud_relay_slot_active' : kind === 'done' ? 'hud_relay_slot_done' : 'hud_relay_slot_waiting']!;
      sv.dot.circle(52, 57, 30).fill(SLOT_COLORS[slot]).stroke({ width: 4, color: ESPRESSO });
      sv.tag.text = slotLabel(slot);
      sv.tag.position.set(52, 57);
      const dark = kind === 'active';
      sv.value.style.fill = dark ? ESPRESSO : 0xfff6e3;
      if (kind === 'done') {
        sv.value.text = formatSplit(s.legSplitsSec[slotLegIndex] ?? 0);
        sv.badge.text = '';
      } else if (kind === 'active') {
        sv.value.text = st && st.phase === 'handoff' ? '0.00s' : formatSplit(s.currentLegElapsedSec);
        sv.badge.text = st && st.phase === 'handoff' ? 'UP NEXT' : 'LIVE';
      } else {
        sv.value.text = st && slotLegIndex === legIdx + 1 ? 'NEXT' : 'WAIT';
        sv.badge.text = '';
      }
      sv.value.position.set(kind === 'done' ? 175 : 190, 52);
      sv.badge.position.set(262, 92);
      sv.badge.style.fill = st && st.phase === 'handoff' ? 0xf5a623 : 0x2e8b3e;
    });

    const legLen = TUNABLES.legDistanceM;
    const prog = st ? st.legProgress01 : 0;
    this.meterMask.clear();
    this.meterMask.rect(105, 0, 830 * prog, 110).fill(0xffffff);
    const teamDone = st ? Math.round(st.teamDistanceM) : 0;
    this.meterText.text = Math.round(prog * legLen) + 'm / ' + legLen + 'm';
    this.meterLeg.text = 'LEG ' + (st?.leg ?? 1) + ' / ' + (st?.totalLegs ?? (pc === 1 ? 2 : pc)) + '    TEAM ' + teamDone + 'm / ' + (st?.totalLegs ?? (pc === 1 ? 2 : pc)) * legLen + 'm';
    const elapsed = st ? st.elapsedSec : 0;
    this.timerText.text = formatSplit(elapsed);

    this.speedFill.clear();
    const sw = Math.max(0, Math.min(1, s.speed01)) * 252;
    if (sw > 4) this.speedFill.roundRect(4, 4, sw, 26, 13).fill({ color: 0xffd93b });

    // dual calibration progress (2P+)
    this.calib.removeChildren().forEach((c) => c.destroy());
    this.calib.visible = !!s.calib && s.phase === 'calibrate';
    if (s.calib && this.calib.visible) {
      const g = new Graphics();
      [[650, s.calib.p1, 0xff6f61], [1270, s.calib.p2, 0x4fb3f6]].forEach(([cx, p, col]) => {
        g.circle(cx!, 250, 56).stroke({ width: 12, color: 0xfff6e3, alpha: 0.5 });
        if ((p as number) > 0) g.arc(cx!, 250, 56, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, p as number)).stroke({ width: 12, color: col as number });
      });
      this.calib.addChild(g);
    }

    if (over) {
      const m = s.summary;
      this.resultLines.time!.text = m ? formatSplit(m.totalTimeSec) : '-';
      this.resultLines.legs!.text = m ? m.legsCompleted + ' / ' + (m.playerCount === 1 ? 2 : m.playerCount) : '-';
      this.resultLines.handoffs!.text = m ? m.perfectHandoffs + m.goodHandoffs + '  (' + m.perfectHandoffs + ' perfect)' : '-';
      this.resultLines.fp!.text = m ? '+' + m.fitPoints + ' FP' : '-';
    }
  }

  destroy(): void {
    this.view.destroy({ children: true });
  }
}
