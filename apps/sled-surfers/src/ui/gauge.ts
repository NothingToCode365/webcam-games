import { Container, Graphics, Sprite, type Text } from "pixi.js";
import { STEERING } from "../game/config.ts";
import type { SteerZone } from "../game/steering.ts";
import type { Textures } from "../render/assets.ts";
import { labelText, STATE_COLOR } from "./atoms.ts";

const R = 200;
const BAND = 40;

export const ZONE_LABEL: Record<SteerZone, string> = {
  dead: "LEVEL · GO STRAIGHT",
  steer: "STEER",
  full: "MAX",
  over: "TOO FAR! EASE BACK",
  lost: "ARMS OUT WIDE",
};

/** Maps dial degrees (0 up, + right) to canvas radians (0 right, clockwise). */
function rad(deg: number): number {
  return ((deg - 90) * Math.PI) / 180;
}

/**
 * Tilt gauge molecule. The colour zones are drawn at runtime from STEERING,
 * so retuning thresholds for small arms moves the bands too.
 */
export class TiltGauge extends Container {
  private readonly zones = new Graphics();
  private readonly armbar: Sprite;
  private readonly marker: Sprite;
  private readonly caption: Text;
  private timeMs = 0;

  constructor(t: Textures) {
    super();
    const dial = new Sprite(t.hud_tilt_dial);
    dial.anchor.set(260 / 520, 258 / 280);
    this.addChild(dial, this.zones);
    this.drawZones();
    this.armbar = new Sprite(t.hud_tilt_armbar);
    this.armbar.anchor.set(0.5);
    this.armbar.position.set(0, -118);
    this.marker = new Sprite(t.hud_tilt_marker);
    this.marker.anchor.set(0.5, 0.5208);
    this.caption = labelText(ZONE_LABEL.dead, 30);
    this.caption.anchor.set(0.5, 1);
    this.caption.position.set(0, -26);
    this.addChild(this.armbar, this.marker, this.caption);
    this.position.set(960, 1018);
  }

  private band(from: number, to: number, color: number, radius: number, width: number): void {
    this.zones.arc(0, 0, radius, rad(from), rad(to)).stroke({ width, color, cap: "butt" });
  }

  private drawZones(): void {
    const max = STEERING.dialMaxDeg;
    const dz = STEERING.deadZoneDeg;
    const full = STEERING.rampEndDeg;
    const over = STEERING.fullLockEndDeg;
    const inner = R;
    // backing so the baked default zones never show through
    this.band(-max, max, 0x17325c, inner, BAND + 6);
    for (const s of [-1, 1]) {
      const a = (x: number): number => (s < 0 ? -x : x);
      this.band(Math.min(a(dz), a(full)), Math.max(a(dz), a(full)), 0x36d67a, inner, BAND);
      this.band(Math.min(a(full), a(over)), Math.max(a(full), a(over)), 0xffb020, inner, BAND);
      this.band(Math.min(a(over), a(max)), Math.max(a(over), a(max)), 0xff4d4d, inner, BAND);
    }
    this.band(-dz, dz, 0xffffff, inner, BAND);
  }

  update(tiltDeg: number, zone: SteerZone, steer: number, dtMs: number): void {
    this.timeMs += dtMs;
    const shown = Math.max(-STEERING.dialMaxDeg, Math.min(STEERING.dialMaxDeg, tiltDeg));
    const a = (shown * Math.PI) / 180;
    this.marker.position.set(Math.sin(a) * R, -Math.cos(a) * R);
    this.marker.rotation = a;
    this.armbar.rotation = a;
    const color = STATE_COLOR[zone];
    this.marker.tint = color;
    this.armbar.tint = color;
    let text = ZONE_LABEL[zone];
    if (zone === "steer") text = steer > 0 ? "STEER RIGHT" : "STEER LEFT";
    if (zone === "full") text = steer > 0 ? "MAX RIGHT" : "MAX LEFT";
    if (this.caption.text !== text) this.caption.text = text;
    this.caption.style.fill = color;
    this.alpha = zone === "lost" ? 0.55 : 1;
    const shake = zone === "over" ? Math.sin((this.timeMs / 1000) * Math.PI * 2 * 8) * 6 : 0;
    this.position.set(960 + shake, 1018);
  }
}
