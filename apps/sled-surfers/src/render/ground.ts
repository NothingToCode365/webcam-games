import { Container, Graphics, Mesh, MeshGeometry, type Texture } from "pixi.js";
import { PROJECTION as P } from "../game/config.ts";

const Z_NEAR = P.focal / (P.frameHeight - P.horizonY);
const Z_FAR = 60;
const ROWS = 90;

interface Strip {
  mesh: Mesh<MeshGeometry>;
  positions: Float32Array;
  uvs: Float32Array;
  kind: "ice" | "snowL" | "snowR";
}

function rowZ(i: number): number {
  // Even spacing in screen y gives even spacing in 1/z.
  const t = i / ROWS;
  const invNear = 1 / Z_NEAR;
  const invFar = 1 / Z_FAR;
  return 1 / (invNear + (invFar - invNear) * t);
}

/** Projected snow banks and ice chute, drawn as textured row strips. */
export class Ground {
  readonly view = new Container();
  private readonly strips: Strip[] = [];
  private readonly walls = new Graphics();

  constructor(ice: Texture, snow: Texture) {
    for (const tex of [ice, snow]) {
      tex.source.addressMode = "repeat";
    }
    for (const kind of ["snowL", "snowR", "ice"] as const) {
      const positions = new Float32Array((ROWS + 1) * 4);
      const uvs = new Float32Array((ROWS + 1) * 4);
      const indices = new Uint32Array(ROWS * 6);
      for (let i = 0; i < ROWS; i++) {
        const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
        indices.set([a, b, c, b, d, c], i * 6);
      }
      const geometry = new MeshGeometry({ positions, uvs, indices });
      const mesh = new Mesh({ geometry, texture: kind === "ice" ? ice : snow });
      this.strips.push({ mesh, positions, uvs, kind });
      this.view.addChild(mesh);
    }
    this.view.addChild(this.walls);
  }

  update(distanceMetres: number, cameraLaneX: number): void {
    const scroll = distanceMetres * 0.32 * (260 / 512);
    const cx = (z: number): number => P.frameWidth / 2 - cameraLaneX * (P.chuteHalfWidthPx / z);
    for (const strip of this.strips) {
      for (let i = 0; i <= ROWS; i++) {
        const z = rowZ(i);
        const y = P.horizonY + P.focal / z;
        const half = P.chuteHalfWidthPx / z;
        const c = cx(z);
        let xl: number, xr: number, ul: number, ur: number;
        const v = (z * 260) / 512 * 0.2 + scroll * 0.2;
        if (strip.kind === "ice") {
          xl = c - half; xr = c + half;
          ul = 0; ur = 2;
        } else if (strip.kind === "snowL") {
          xl = -2000; xr = c - half;
          ul = 0; ur = (xr - xl) / 512 / z * 1.2 + 0;
        } else {
          xl = c + half; xr = P.frameWidth + 2000;
          ul = 0; ur = (xr - xl) / 512 / z * 1.2;
        }
        const o = i * 4;
        strip.positions[o] = xl;
        strip.positions[o + 1] = y;
        strip.positions[o + 2] = xr;
        strip.positions[o + 3] = y;
        strip.uvs[o] = ul;
        strip.uvs[o + 1] = v;
        strip.uvs[o + 2] = ur;
        strip.uvs[o + 3] = v;
      }
      strip.mesh.geometry.getBuffer("aPosition").update();
      strip.mesh.geometry.getBuffer("aUV").update();
    }

    // Chute walls: ice_shadow band then a snow_shadow lip, as quads per row.
    const g = this.walls;
    g.clear();
    for (let i = 0; i < ROWS; i++) {
      const zf = rowZ(i + 1), zn = rowZ(i);
      const yn = P.horizonY + P.focal / zn, yf = P.horizonY + P.focal / zf;
      for (const side of [-1, 1]) {
        const edgeN = cx(zn) + side * (P.chuteHalfWidthPx / zn);
        const edgeF = cx(zf) + side * (P.chuteHalfWidthPx / zf);
        const wN = 0.075 * (P.chuteHalfWidthPx / zn);
        const wF = 0.075 * (P.chuteHalfWidthPx / zf);
        g.poly([edgeN, yn, edgeF, yf, edgeF + side * wF, yf, edgeN + side * wN, yn]).fill(0x2e86c9);
        const lipN = wN * 0.45, lipF = wF * 0.45;
        g.poly([
          edgeN + side * wN, yn, edgeF + side * wF, yf,
          edgeF + side * (wF + lipF), yf, edgeN + side * (wN + lipN), yn,
        ]).fill(0xb3d7ef);
      }
    }
  }
}
