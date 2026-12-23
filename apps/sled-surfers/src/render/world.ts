import { Container, Mesh, MeshGeometry, Sprite } from "pixi.js";
import { PROJECTION as P } from "../game/config.ts";
import { depthOf, fogAt, project } from "../game/projection.ts";
import type { Simulation } from "../game/sim.ts";
import type { EntityKind } from "../game/spawn.ts";
import type { Textures } from "./assets.ts";

interface Look {
  texture: keyof Textures;
  anchor: [number, number];
  scale: number;
}

const LOOK: Record<EntityKind, Look> = {
  pine: { texture: "obs_pine", anchor: [0.5, 0.9739], scale: 1 },
  lamp_post: { texture: "obs_lamp_post", anchor: [0.5, 0.9696], scale: 1 },
  snowplow: { texture: "obs_snowplow", anchor: [0.5, 0.9611], scale: 1 },
  ice_wall: { texture: "obs_ice_wall", anchor: [0.5, 0.9667], scale: 1 },
  ramp: { texture: "ramp_jump", anchor: [0.5, 0.9583], scale: 1 },
  coin: { texture: "pickup_coin", anchor: [0.5, 0.5], scale: 1 },
  gem: { texture: "pickup_gem", anchor: [0.5, 0.5], scale: 1 },
  ice_tower: { texture: "scenery_ice_tower", anchor: [0.5, 0.9821], scale: 1 },
  cabin: { texture: "scenery_cabin", anchor: [0.5, 0.9706], scale: 1 },
  road_pine: { texture: "obs_pine", anchor: [0.5, 0.9739], scale: 1 },
  speed_pad: { texture: "decal_speed_pad", anchor: [0.5, 0.5], scale: 1 },
  heart: { texture: "pickup_heart", anchor: [0.5, 0.5], scale: 1 },
};

const FOG = { r: 0xc8, g: 0xec, b: 0xff };

function fogTint(z: number): number {
  const f = fogAt(z);
  const mix = (c: number, target: number): number => Math.round(c + (target - c) * f);
  return (mix(255, FOG.r) << 16) | (mix(255, FOG.g) << 8) | mix(255, FOG.b);
}

/** Depth-sorted billboards for obstacles, pickups and scenery. */
export class WorldView {
  readonly view = new Container();
  private readonly sprites = new Map<number, Sprite>();
  private blurPx = 0;
  private readonly ghosts: Sprite[] = [];
  private ghostCount = 0;

  /** Near-side motion blur length in px (0 = off). Cheap: 3 ghost copies per near roadside object. */
  setBlur(px: number): void {
    this.blurPx = px;
  }

  private readonly decals = new Map<number, Mesh<MeshGeometry>>();
  private readonly textures: Textures;

  constructor(textures: Textures) {
    this.textures = textures;
    this.view.sortableChildren = true;
  }

  draw(sim: Simulation, timeMs: number): void {
    const seen = new Set<number>();
    this.ghostCount = 0;
    for (const e of sim.entities) {
      const ahead = e.s - sim.distance;
      const z = depthOf(ahead);
      if (z < P.despawnZ || z > P.spawnZ + 4) continue;
      if (e.taken && (e.kind === "coin" || e.kind === "gem" || e.kind === "heart")) continue;
      seen.add(e.id);
      if (e.kind === "speed_pad") {
        this.drawPad(e.id, e.laneX, z, sim.cameraLaneX, e.taken);
        continue;
      }
      let sprite = this.sprites.get(e.id);
      const look = LOOK[e.kind];
      if (!sprite) {
        sprite = new Sprite(this.textures[look.texture]);
        sprite.anchor.set(look.anchor[0], look.anchor[1]);
        this.sprites.set(e.id, sprite);
        this.view.addChild(sprite);
      }
      const p = project(e.laneX, z, sim.cameraLaneX);
      let y = p.y;
      if (e.kind === "heart") y -= 70 / z + Math.sin((timeMs / 1200) * Math.PI * 2 + e.id) * 6 / z;
      if (e.kind === "coin" || e.kind === "gem") {
        y -= 70 / z + Math.sin(timeMs / 1200 * Math.PI * 2 + e.id) * 6 / z;
      }
      sprite.position.set(p.x, y);
      const s = p.scale * look.scale;
      sprite.scale.set(s);
      if (e.kind === "coin") sprite.scale.x = s * Math.cos((timeMs / 900) * Math.PI * 2 + e.id);
      sprite.zIndex = -z;
      if (this.blurPx > 1 && z < 2.6 && Math.abs(e.laneX) > 1.0 && (e.kind === "road_pine" || e.kind === "cabin" || e.kind === "ice_tower")) {
        // smear along screen motion: away from the vanishing point, outward and down
        const vx = p.x - 960, vy = p.y - 430;
        const vl = Math.hypot(vx, vy) || 1;
        for (let g = 1; g <= 3; g++) {
          let ghost = this.ghosts[this.ghostCount];
          if (!ghost) {
            ghost = new Sprite(sprite.texture);
            this.ghosts.push(ghost);
            this.view.addChild(ghost);
          }
          this.ghostCount++;
          ghost.visible = true;
          ghost.texture = sprite.texture;
          ghost.anchor.copyFrom(sprite.anchor);
          ghost.scale.copyFrom(sprite.scale);
          const d = (this.blurPx * g) / 3;
          ghost.position.set(p.x + (vx / vl) * d, y + (vy / vl) * d);
          ghost.alpha = 0.28;
          ghost.tint = sprite.tint;
          ghost.zIndex = -z - 0.005;
        }
      }
      sprite.tint = fogTint(z);
      sprite.alpha = 1;
      if (e.taken && e.solid) sprite.alpha = 0.55;
    }
    for (const [id, sprite] of this.sprites) {
      if (!seen.has(id)) {
        sprite.destroy();
        this.sprites.delete(id);
      }
    }
    for (let g = this.ghostCount; g < this.ghosts.length; g++) this.ghosts[g]!.visible = false;
    for (const [id, mesh] of this.decals) {
      if (!seen.has(id)) {
        mesh.destroy();
        this.decals.delete(id);
      }
    }
  }

  /** Speed pad as a decal lying flat on the track: a quad projected at its four ground corners. */
  private drawPad(id: number, laneX: number, z: number, cam: number, used: boolean): void {
    let mesh = this.decals.get(id);
    if (!mesh) {
      const positions = new Float32Array(8);
      const uvs = new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]);
      const indices = new Uint32Array([0, 1, 2, 0, 2, 3]);
      mesh = new Mesh({ geometry: new MeshGeometry({ positions, uvs, indices }), texture: this.textures.decal_speed_pad });
      this.decals.set(id, mesh);
      this.view.addChild(mesh);
    }
    const pos = mesh.geometry.positions as Float32Array;
    const hw = 0.31; // footprint 0.62 lane wide
    const dz = 1.1 * 0.32 / 2; // footprint 1.10 z deep
    const zFar = z + dz, zNear = Math.max(0.3, z - dz);
    const a = project(laneX - hw, zFar, cam), b = project(laneX + hw, zFar, cam);
    const c = project(laneX + hw, zNear, cam), d = project(laneX - hw, zNear, cam);
    pos.set([a.x, a.y, b.x, b.y, c.x, c.y, d.x, d.y]);
    mesh.geometry.getBuffer("aPosition").update();
    mesh.zIndex = -z + 0.01;
    mesh.alpha = used ? 0.5 : 1;
    mesh.tint = fogTint(z);
  }

  clear(): void {
    for (const s of this.sprites.values()) s.destroy();
    this.sprites.clear();
    for (const m of this.decals.values()) m.destroy();
    this.decals.clear();
  }
}
