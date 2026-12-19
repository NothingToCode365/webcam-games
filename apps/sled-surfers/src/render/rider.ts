import { Container, Sprite } from "pixi.js";
import { RIDER, SPEED } from "../game/config.ts";
import { project } from "../game/projection.ts";
import { PROJECTION as P } from "../game/config.ts";
import type { Simulation } from "../game/sim.ts";
import type { Textures } from "./assets.ts";

export class RiderView {
  readonly view = new Container();
  private readonly center: Sprite;
  private readonly left: Sprite;
  private readonly right: Sprite;
  private lean = 0;
  flashMs = 0;

  constructor(t: Textures) {
    const make = (tex: Textures["player_center"]): Sprite => {
      const s = new Sprite(tex);
      s.anchor.set(0.5, 0.8933);
      return s;
    };
    this.center = make(t.player_center);
    this.left = make(t.player_lean_left);
    this.right = make(t.player_lean_right);
    this.view.addChild(this.center, this.left, this.right);
  }

  bonk(): void {
    this.flashMs = 240;
  }

  draw(sim: Simulation, steer: number, dtMs: number): { x: number; y: number } {
    const p = project(sim.laneX, P.riderZ, sim.cameraLaneX);
    let y = p.y;
    let scale = P.riderScale;
    if (sim.airborne) {
      const t = 1 - sim.airMs / SPEED.airMs;
      y -= Math.sin(t * Math.PI) * 150;
      scale *= 1.15;
    }
    this.view.position.set(p.x, y);
    this.view.scale.set(scale);
    this.lean += (steer - this.lean) * Math.min(1, dtMs / 100);
    this.view.rotation = (this.lean * 6 * Math.PI) / 180;
    const mag = Math.abs(steer);
    this.center.visible = mag < RIDER.leanThreshold;
    this.left.visible = !this.center.visible && steer < 0;
    this.right.visible = !this.center.visible && steer > 0;
    this.flashMs = Math.max(0, this.flashMs - dtMs);
    const flash = this.flashMs > 0 && Math.floor(this.flashMs / 60) % 2 === 0;
    for (const s of [this.center, this.left, this.right]) s.tint = flash ? 0x9fd0ff : 0xffffff;
    return { x: p.x, y: p.y };
  }
}
