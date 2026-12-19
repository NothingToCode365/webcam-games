import {
  AlphaFilter,
  Assets,
  Container,
  Sprite,
  type Application,
  type Texture,
} from "pixi.js";
import type { ArmPose } from "../game/doll.ts";
import type { DollFrame } from "../game/doll-controller.ts";
import {
  DOLL_ART_BASE,
  REQUIRED_POINTS,
  validateDollManifest,
  type DollManifest,
  type DollPartName,
} from "./manifest.ts";

type Side = "left" | "right";

/** Loads and validates the manifest and every part texture from this origin. */
export async function loadDollArt(): Promise<{ manifest: DollManifest; textures: Record<DollPartName, Texture> }> {
  const response = await fetch(`${DOLL_ART_BASE}manifest.json`);
  if (!response.ok) throw new Error(`Doll manifest HTTP ${response.status}`);
  const manifest = validateDollManifest(await response.json());
  const names = Object.keys(REQUIRED_POINTS) as DollPartName[];
  const loaded = await Promise.all(
    names.map((name) => Assets.load<Texture>(`${DOLL_ART_BASE}${manifest.parts[name].file}`)),
  );
  const textures = {} as Record<DollPartName, Texture>;
  names.forEach((name, index) => {
    textures[name] = loaded[index];
  });
  return { manifest, textures };
}

interface ArmSprites {
  upper: Sprite;
  forearm: Sprite;
}

/**
 * Thin Pixi adapter: places the Designer's Sponge Buddy sprites from a DollPose.
 * Parts pivot on the manifest anchors; the screen-left arm and mitt use
 * scale.x = -1, as the manifest's mirroring rule says.
 *
 * Alpha is applied per group, not per sprite, so overlapping parts do not
 * darken: an AlphaFilter fades torso + head + arms as one flattened image,
 * and another fades both mitts as one. The face is its own sprite at the
 * face alpha, drawn above the body group and below the mitts.
 */
export class DollView {
  readonly root = new Container();
  private readonly bodyGroup = new Container();
  private readonly mittGroup = new Container();
  private readonly manifest: DollManifest;
  private readonly torso: Sprite;
  private readonly head: Sprite;
  private readonly face: Sprite;
  private readonly arms: Record<Side, ArmSprites>;
  private readonly mitts: Record<Side, Sprite>;

  constructor(app: Application, manifest: DollManifest, textures: Record<DollPartName, Texture>) {
    this.manifest = manifest;
    const make = (name: DollPartName, pivot: string): Sprite => {
      const sprite = new Sprite(textures[name]);
      const [ax, ay] = manifest.parts[name].points[pivot].anchor;
      sprite.anchor.set(ax, ay);
      return sprite;
    };
    const arm = (): ArmSprites => ({
      upper: make("sp_upper_arm", "shoulder"),
      forearm: make("sp_forearm", "elbow"),
    });
    this.torso = make("sp_torso", "shoulder_left");
    // The torso pivots on the shoulder midpoint, halfway between its shoulders.
    const left = manifest.parts.sp_torso.points.shoulder_left.anchor;
    const right = manifest.parts.sp_torso.points.shoulder_right.anchor;
    this.torso.anchor.set((left[0] + right[0]) / 2, (left[1] + right[1]) / 2);
    this.head = make("sp_head_base", "neck");
    this.face = make("sp_face_happy", "face_anchor");
    this.face.alpha = manifest.render.face_alpha;
    this.arms = { left: arm(), right: arm() };
    this.mitts = { left: make("sp_mitt", "wrist"), right: make("sp_mitt", "wrist") };

    // Draw order: torso, head, (face), arms left then right; mitts on top.
    this.bodyGroup.addChild(
      this.torso,
      this.head,
      this.arms.left.upper,
      this.arms.left.forearm,
      this.arms.right.upper,
      this.arms.right.forearm,
    );
    this.bodyGroup.filters = [new AlphaFilter({ alpha: manifest.render.body_alpha })];
    this.mittGroup.addChild(this.mitts.left, this.mitts.right);
    this.mittGroup.filters = [new AlphaFilter({ alpha: manifest.render.mitt_alpha })];
    this.root.addChild(this.bodyGroup, this.face, this.mittGroup);

    this.root.visible = false;
    app.stage.addChild(this.root);
  }

  draw(frame: DollFrame | null): void {
    if (!frame) {
      this.root.visible = false;
      return;
    }
    this.root.visible = true;
    const { pose } = frame;
    const s = pose.scale;

    this.torso.position.set(pose.torso.x, pose.torso.y);
    this.torso.rotation = pose.torso.rotation;
    this.torso.scale.set(s);

    this.head.position.set(pose.head.x, pose.head.y);
    this.head.rotation = pose.head.rotation;
    this.head.scale.set(s);

    // Face anchor sits on the head's face_anchor, rotated with the head.
    const headPart = this.manifest.parts.sp_head_base;
    const neck = headPart.points.neck;
    const faceAnchor = headPart.points.face_anchor;
    const dx = (faceAnchor.x - neck.x) * s;
    const dy = (faceAnchor.y - neck.y) * s;
    const c = Math.cos(pose.head.rotation);
    const sn = Math.sin(pose.head.rotation);
    this.face.position.set(pose.head.x + dx * c - dy * sn, pose.head.y + dx * sn + dy * c);
    this.face.rotation = pose.head.rotation;
    this.face.scale.set(s);

    this.placeArm("left", pose.arms.left, s);
    this.placeArm("right", pose.arms.right, s);
  }

  private placeArm(side: Side, arm: ArmPose, s: number): void {
    const sx = arm.mirror ? -s : s;
    const sprites = this.arms[side];
    const place = (sprite: Sprite, x: number, y: number, rotation: number): void => {
      sprite.position.set(x, y);
      sprite.rotation = rotation;
      sprite.scale.set(sx, s);
    };
    place(sprites.upper, arm.upper.x, arm.upper.y, arm.upper.rotation);
    place(sprites.forearm, arm.forearm.x, arm.forearm.y, arm.forearm.rotation);
    // The mitt hangs from the wrist and follows the forearm.
    place(this.mitts[side], arm.hand.x, arm.hand.y, arm.hand.rotation);
  }
}
