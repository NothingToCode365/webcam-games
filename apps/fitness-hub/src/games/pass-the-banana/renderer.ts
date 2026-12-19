import { Assets, Container, Graphics, Sprite, type Texture } from "pixi.js";
import { ESPRESSO, displayText } from "../bouncy-hurdles/renderer.ts";
import type { PassTheBananaEvent, RelayState } from "./sim.ts";
import { TUNABLES, type RelaySlot } from "./tunables.ts";
import { SLOT_COLORS, sideXFor, slotLabel } from "./slots.ts";

export { displayText, ESPRESSO };

export const RELAY_ASSETS = [
  "ar_relay_track",
  "ar_handoff_zone",
  "ar_lunge_pad_left",
  "ar_lunge_pad_right",
  "prop_banana_baton",
  "fx_baton_burst",
  "fx_leg_complete_stars",
  "fx_speed_sparks",
  "hud_banner_handoff",
  "hud_callout_go",
  "hud_pill_back",
  "hud_relay_slot_active",
  "hud_relay_slot_done",
  "hud_relay_slot_waiting",
  "hud_meter_leg_bg",
  "hud_meter_leg_fill",
] as const;

const HUB_ASSETS = ["hud_btn_primary", "hud_btn_secondary", "hud_panel_results", "icon_fit_points"] as const;

export async function loadPassTheBananaTextures(): Promise<Record<string, Texture>> {
  const out: Record<string, Texture> = {};
  await Promise.all([
    ...RELAY_ASSETS.map(async (n) => {
      out[n] = await Assets.load<Texture>({ alias: "ptb/" + n, src: "./assets/pass-the-banana/" + n + ".png" });
    }),
    ...HUB_ASSETS.map(async (n) => {
      out["hub/" + n] = await Assets.load<Texture>({ alias: "hub/" + n, src: "./assets/hub/" + n + ".png" });
    }),
  ]);
  return out;
}

const VP_Y = 560;
const NEAR_Y = 1080;
const ACTION_Y = 950;

function depth(y: number): number {
  return (y - VP_Y) / (NEAR_Y - VP_Y);
}

export interface RelayRenderFrame {
  state: RelayState | null;
  playerCount: number;
  racing: boolean;
  approaching: boolean;
}

interface Flight {
  t: number;
  fromX: number;
  toX: number;
}

interface Floater {
  view: Container;
  age: number;
  life: number;
}

/** Live-camera AR renderer for Pass the Banana: track, markers, handoff zone, baton, spotlight, FX. */
export class PassTheBananaRenderer {
  readonly view = new Container();
  private readonly tex: Record<string, Texture>;
  private readonly track = new Sprite();
  private readonly markers = new Graphics();
  private readonly finishLine = new Graphics();
  private readonly zone = new Sprite();
  private readonly zoneRing = new Graphics();
  private readonly spotlight = new Graphics();
  private readonly spotlightLabel: ReturnType<typeof displayText>;
  private readonly baton = new Sprite();
  private readonly prompt = new Container();
  private readonly promptSub: ReturnType<typeof displayText>;
  private readonly fxLayer = new Container();
  private flight: Flight | null = null;
  private floaters: Floater[] = [];
  private timeMs = 0;
  private scrollM = 0;

  constructor(tex: Record<string, Texture>) {
    this.tex = tex;
    this.view.label = "pass-the-banana-ar";
    this.track.texture = tex.ar_relay_track!;
    this.zone.texture = tex.ar_handoff_zone!;
    this.zone.anchor.set(0.5);
    this.zone.position.set(TUNABLES.handoffZone.centerX, TUNABLES.handoffZone.centerY + 20);
    this.zone.visible = false;
    this.baton.texture = tex.prop_banana_baton!;
    this.baton.anchor.set(0.5);
    this.baton.scale.set(0.55);
    this.spotlightLabel = displayText("P1 GO!", 54, 0xffffff);
    this.spotlightLabel.anchor.set(0.5);

    const banner = new Sprite(tex.hud_banner_handoff!);
    banner.anchor.set(0.5);
    banner.position.set(960, 340);
    const title = displayText("PASS THE BANANA!", 64, ESPRESSO, false);
    title.anchor.set(0.5);
    title.position.set(960, 336);
    const pill = new Graphics().roundRect(960 - 330, 455, 660, 64, 32).fill({ color: 0x18120e, alpha: 0.78 }).stroke({ width: 5, color: 0xfff6e3 });
    this.promptSub = displayText("WAVE OR HIGH-FIVE!", 34, 0xffd93b);
    this.promptSub.anchor.set(0.5);
    this.promptSub.position.set(960, 487);
    this.prompt.addChild(banner, title, pill, this.promptSub);
    this.prompt.visible = false;

    this.view.addChild(this.track, this.markers, this.finishLine, this.zone, this.zoneRing, this.spotlight, this.spotlightLabel, this.baton, this.fxLayer, this.prompt);
  }

  clearRound(): void {
    for (const f of this.floaters) f.view.destroy({ children: true });
    this.floaters = [];
    this.flight = null;
    this.scrollM = 0;
  }

  handle(e: PassTheBananaEvent, playerCount: number): void {
    if (e.type === "handoff_ready") {
      this.burst(960, 560, "fx_leg_complete_stars", 0.8);
    } else if (e.type === "handoff_completed") {
      this.flight = { t: 0, fromX: sideXFor(e.from, playerCount), toX: sideXFor(e.to, playerCount) };
      this.burst(960, 640, "fx_baton_burst", 1);
      const text = e.tier === "perfect" ? "PERFECT PASS!" : e.tier === "good" ? "GOOD PASS!" : "BANANA PASSED!";
      this.floater(text, 960, 600, e.tier === "perfect" ? 0xffd93b : 0xfff6e3);
    } else if (e.type === "relay_finished") {
      this.burst(960, 700, "fx_leg_complete_stars", 1.1);
    }
  }

  private burst(x: number, y: number, name: string, scale: number): void {
    const s = new Sprite(this.tex[name]!);
    s.anchor.set(0.5);
    s.position.set(x, y);
    s.scale.set(scale * 0.6);
    this.fxLayer.addChild(s);
    this.floaters.push({
      view: s,
      age: 0,
      life: 900,
    });
    (s as Sprite & { burst?: boolean }).burst = true;
    void scale;
  }

  private floater(text: string, x: number, y: number, color: number): void {
    const t = displayText(text, 72, color);
    t.anchor.set(0.5);
    t.position.set(x, y);
    this.fxLayer.addChild(t);
    this.floaters.push({ view: t, age: 0, life: 1400 });
  }

  update(dtMs: number, f: RelayRenderFrame): void {
    this.timeMs += dtMs;
    const st = f.state;
    const pc = f.playerCount;

    // scrolling distance markers on the track (perspective rows)
    if (st && st.phase === "leg") this.scrollM += st.speedMps * (dtMs / 1000);
    const g = this.markers;
    g.clear();
    if (f.racing) {
      const spacing = 10; // metres
      const off = this.scrollM % spacing;
      for (let m = -spacing; m < 140; m += spacing) {
        const d = m + (spacing - off); // distance ahead
        const u = 1 - d / 60; // 1 at action line, 0 far
        if (u < 0 || u > 1.25) continue;
        const y = ACTION_Y - (ACTION_Y - 660) * (1 - u) ** 1.6;
        if (y < 650 || y > 1070) continue;
        const k = depth(y) / depth(ACTION_Y);
        const halfW = 405 * 1.5 * k;
        g.moveTo(960 - halfW * 0.92, y).lineTo(960 + halfW * 0.92, y).stroke({ width: Math.max(2, 6 * k), color: 0xfff6e3, alpha: 0.35 });
      }
    }

    // finish line on the final leg
    const fl = this.finishLine;
    fl.clear();
    const finalLeg = !!st && st.leg === st.totalLegs && st.phase !== "handoff";
    if (f.racing && finalLeg && st) {
      const remaining = TUNABLES.legDistanceM - st.legDistanceM;
      const u = 1 - remaining / 60;
      if (u > 0) {
        const y = Math.min(1060, ACTION_Y - (ACTION_Y - 660) * (1 - Math.min(1, u)) ** 1.6 + (u > 1 ? (u - 1) * 300 : 0));
        const k = depth(y) / depth(ACTION_Y);
        const halfW = 640 * k;
        const cells = 12;
        const cw = (halfW * 2) / cells;
        for (let i = 0; i < cells; i++) {
          for (let r = 0; r < 2; r++) {
            fl.rect(960 - halfW + i * cw, y - 24 * k + r * 12 * k, cw, 12 * k).fill((i + r) % 2 === 0 ? 0x18120e : 0xfff6e3);
          }
        }
      }
    }

    // handoff zone
    const inHandoff = !!st && st.phase === "handoff";
    const showZone = f.racing && (inHandoff || f.approaching);
    this.zone.visible = showZone;
    const pulse = 0.5 + 0.5 * Math.sin(this.timeMs / (inHandoff ? 160 : 320));
    this.zone.alpha = inHandoff ? 0.7 + 0.3 * pulse : 0.3 + 0.3 * pulse;
    this.prompt.visible = f.racing && (inHandoff || f.approaching);
    const zr = this.zoneRing;
    zr.clear();
    if (f.racing && inHandoff && st) {
      const assist = Math.min(1, st.handoffElapsedSec / TUNABLES.handoff.autoAssistTimeoutS);
      const prog = Math.max(assist, st.handoffDwell01);
      // progress ring sits just outside the zone footprint so it reads over the live camera
      const cx = 960, cy = 980, rad = 330;
      zr.ellipse(cx, cy, rad, rad * 0.42).stroke({ width: 12, color: 0x18120e, alpha: 0.45 });
      // arc approximated by polyline
      const steps = Math.max(2, Math.round(60 * prog));
      zr.moveTo(cx, cy - rad * 0.42);
      for (let i = 1; i <= steps; i++) {
        const a = -Math.PI / 2 + (Math.PI * 2 * prog * i) / steps;
        zr.lineTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad * 0.42);
      }
      zr.stroke({ width: 14, color: 0xffd93b, alpha: 1 });
    }
    if (st && inHandoff) {
      const next = st.activeRunner;
      this.promptSub.text = pc <= 1 ? "STEP IN OR WAVE TO GRAB!" : slotLabel(next) + " STEP IN OR WAVE TO GRAB!";
    } else {
      this.promptSub.text = "GET READY TO PASS THE BANANA!";
    }

    // spotlight + baton follow active runner side
    const sp = this.spotlight;
    sp.clear();
    const showRunner = f.racing && !!st && st.phase !== "finished";
    this.spotlightLabel.visible = showRunner;
    this.baton.visible = f.racing && !!st;
    if (st) {
      const active: RelaySlot = st.activeRunner;
      const x = sideXFor(active, pc);
      const bob = Math.sin(this.timeMs / 180) * 6;
      sp.ellipse(x, 985, 190, 62).fill({ color: SLOT_COLORS[active], alpha: 0.22 + 0.1 * pulse }).stroke({ width: 8, color: SLOT_COLORS[active], alpha: 0.9 });
      this.spotlightLabel.text = st.phase === "handoff" ? slotLabel(active) + " UP NEXT!" : slotLabel(active) + " GO!";
      // during a handoff the zone occupies the floor, so lift the "UP NEXT" label above it
      this.spotlightLabel.position.set(inHandoff ? x + (x < 960 ? -150 : x > 960 ? 150 : 330) : x, inHandoff ? 800 : 905);
      this.spotlight.visible = showRunner;

      if (this.flight) {
        this.flight.t += dtMs / 700;
        const p = Math.min(1, this.flight.t);
        const bx = this.flight.fromX + (this.flight.toX - this.flight.fromX) * p;
        const by = 600 - Math.sin(Math.PI * p) * 220;
        this.baton.position.set(bx, by);
        this.baton.rotation = p * Math.PI * 2;
        if (p >= 1) {
          this.flight = null;
          this.baton.rotation = -0.3;
        }
      } else {
        if (inHandoff) {
          // waiting for the pass: hold the banana over the centre of the exchange zone
          this.baton.position.set(960, 590 + bob);
        } else {
          // beside the active runner, on the side facing the centre of the track
          const side = pc <= 1 ? 150 : x < 960 ? 110 : -110;
          this.baton.position.set(x + side, 680 + bob);
        }
        this.baton.rotation = -0.3 + Math.sin(this.timeMs / 300) * 0.08;
      }
    }

    // fx
    for (const fl2 of this.floaters) {
      fl2.age += dtMs;
      const p = fl2.age / fl2.life;
      const isBurst = (fl2.view as Container & { burst?: boolean }).burst === true;
      if (isBurst) {
        fl2.view.scale.set(0.6 + p * 0.6);
        fl2.view.alpha = 1 - p;
      } else {
        fl2.view.y -= dtMs * 0.05;
        fl2.view.alpha = p < 0.7 ? 1 : 1 - (p - 0.7) / 0.3;
      }
    }
    const keep: Floater[] = [];
    for (const fl2 of this.floaters) {
      if (fl2.age >= fl2.life) fl2.view.destroy({ children: true });
      else keep.push(fl2);
    }
    this.floaters = keep;
  }

  destroy(): void {
    this.view.destroy({ children: true });
  }
}
