import { Container, Sprite } from "pixi.js";
import { PROJECTION as P } from "../game/config.ts";
import { project } from "../game/projection.ts";
import type { Textures } from "./assets.ts";

interface Streak {
  sprite: Sprite;
  side: number;
  lane: number;
  age: number;
  life: number;
  slip: number;
  variant: number;
}

const LANES = [0.47, 0.62, 0.78, 0.95];
const FACTOR = [1, 0.9, 0.85, 0.6];

/** Boost bursts, pad hits, slipstream streaks, speed vignette and floating callouts. */
export class Effects {
  readonly behind = new Container(); // under the rider
  readonly front = new Container(); // over the rider, under HUD
  readonly vignette: Sprite;
  private streaks: Streak[] = [];
  private bursts: { sprite: Sprite; ms: number; clean: boolean }[] = [];
  private spawnMs = 0;
  private readonly t: Textures;

  constructor(t: Textures) {
    this.t = t;
    this.vignette = new Sprite(t.fx_speed_vignette);
    this.vignette.width = 1920;
    this.vignette.height = 1080;
    this.vignette.alpha = 0;
    this.front.addChild(this.vignette);
  }

  burst(at: { x: number; y: number }, clean: boolean, pad = false): void {
    const s = new Sprite(pad ? this.t.fx_pad_hit : clean ? this.t.fx_boost_burst_clean : this.t.fx_boost_burst);
    s.anchor.set(0.5, 218 / 280);
    s.position.set(at.x, at.y);
    this.behind.addChild(s);
    this.bursts.push({ sprite: s, ms: 0, clean });
  }

  update(dtMs: number, rider: { x: number; y: number; laneX: number; cameraLaneX: number }, slip: number, speed01: number, boosting: boolean): void {
    for (const b of this.bursts) {
      b.ms += dtMs;
      const k = Math.min(1, b.ms / 350);
      const e = 1 - Math.pow(1 - k, 3);
      const sc = 0.6 + ((b.clean ? 1.4 : 1.3) - 0.6) * e;
      b.sprite.scale.set(sc, sc * 0.8);
      b.sprite.alpha = b.ms < 120 ? 1 : Math.max(0, 1 - (b.ms - 120) / 230);
    }
    for (const b of this.bursts.filter((b) => b.ms >= 350)) b.sprite.destroy();
    this.bursts = this.bursts.filter((b) => b.ms < 350);

    // Slipstream streaks beside the rider.
    this.spawnMs -= dtMs;
    if (slip > 0.05 && this.spawnMs <= 0) {
      this.spawnMs = 90;
      const perSide = 1 + Math.round(3 * slip);
      for (const side of [-1, 1]) {
        for (let k = 0; k < perSide; k++) {
          const variants = [this.t.fx_slipstream_a, this.t.fx_slipstream_b, this.t.fx_slipstream_c];
          const r = Math.random();
          const variant = r < 0.45 ? 0 : r < 0.75 ? 1 : 2;
          const s = new Sprite(variants[variant]);
          s.blendMode = "add";
          s.anchor.set(0.5, 0);
          this.behind.addChild(s);
          this.streaks.push({ sprite: s, side, lane: k, age: 0, life: 260 + 160 * slip, slip, variant });
        }
      }
    }
    for (const st of this.streaks) {
      st.age += dtMs;
      const k = st.age / st.life;
      const lane = rider.laneX + st.side * LANES[st.lane]!;
      // Head near the tube (rider z + 0.02..0.12), tail toward the camera by the spec depth span.
      const span = (0.35 + 0.35 * st.slip) * (0.8 + 0.4 * speed01);
      const zHead = P.riderZ + 0.07 - k * 0.08;
      const zTail = Math.max(0.3, zHead - span);
      const head = project(lane, Math.max(0.3, zHead), rider.cameraLaneX);
      const tail = project(lane, zTail, rider.cameraLaneX);
      const dx = tail.x - head.x, dy = tail.y - head.y;
      st.sprite.position.set(head.x, head.y);
      st.sprite.rotation = Math.atan2(dy, dx) - Math.PI / 2;
      st.sprite.height = Math.max(10, Math.hypot(dx, dy));
      const w = (st.variant === 1 ? 1.25 : st.variant === 2 ? 0.75 : 1) * (18 - st.lane * 2.6);
      st.sprite.width = w * Math.max(0.6, head.scale);
      if (st.variant === 1) st.sprite.scale.x *= st.side; // curve outward on the right
      const fade = k > 0.6 ? 1 - (k - 0.6) / 0.4 : Math.min(1, st.age / 60);
      st.sprite.alpha = Math.min(0.95, Math.max(0.35, st.slip) * FACTOR[st.lane]! * fade);
    }
    for (const st of this.streaks.filter((s) => s.age >= s.life)) st.sprite.destroy();
    this.streaks = this.streaks.filter((s) => s.age >= s.life ? false : true);

    let v = speed01 <= 0.55 ? 0 : 0.45 * ((speed01 - 0.55) / 0.45);
    if (boosting) v += 0.1;
    this.vignette.alpha = Math.min(0.55, v);
  }

  clear(): void {
    for (const s of this.streaks) s.sprite.destroy();
    this.streaks = [];
  }
}
