/** Pure validation of the Designer's Sponge Buddy manifest. No fetch here. */

export const DOLL_ART_BASE = "/art/sponge/";

export type DollPartName =
  | "sp_head_base"
  | "sp_face_happy"
  | "sp_face_celebrate"
  | "sp_torso"
  | "sp_upper_arm"
  | "sp_forearm"
  | "sp_mitt";

/** Every part and the pivots the doll needs from it. The same sp_mitt is used on both wrists. */
export const REQUIRED_POINTS: Record<DollPartName, readonly string[]> = {
  sp_head_base: ["neck", "face_anchor"],
  sp_face_happy: ["face_anchor"],
  sp_face_celebrate: ["face_anchor"],
  sp_torso: ["neck", "shoulder_left", "shoulder_right", "hip_left", "hip_right"],
  sp_upper_arm: ["shoulder", "elbow"],
  sp_forearm: ["elbow", "wrist"],
  sp_mitt: ["wrist", "wipe_center"],
};

export interface ManifestPoint {
  x: number;
  y: number;
  anchor: [number, number];
}

export interface ManifestPart {
  file: string;
  width: number;
  height: number;
  points: Record<string, ManifestPoint>;
}

export interface MittPart extends ManifestPart {
  /** Wipe hit circle radius in mitt image pixels. */
  wipe_radius: number;
}

export interface RenderAlphas {
  body_alpha: number;
  face_alpha: number;
  /** sp_mitt.suggested_alpha when present, otherwise render.mitt_alpha_default. */
  mitt_alpha: number;
}

export interface DollManifest {
  parts: Record<Exclude<DollPartName, "sp_mitt">, ManifestPart> & { sp_mitt: MittPart };
  render: RenderAlphas;
  layer_order_back_to_front: string[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function alpha(value: unknown, what: string): number {
  if (typeof value !== "number" || !(value > 0) || value > 1) {
    throw new Error(`Doll manifest render ${what} must be an alpha in (0, 1]`);
  }
  return value;
}

function readPoint(part: string, name: string, value: unknown): ManifestPoint {
  if (!isRecord(value)) throw new Error(`Manifest pivot ${part}.${name} is malformed`);
  const { x, y, anchor } = value;
  if (typeof x !== "number" || typeof y !== "number") {
    throw new Error(`Manifest pivot ${part}.${name} is malformed`);
  }
  if (
    !Array.isArray(anchor) ||
    anchor.length !== 2 ||
    typeof anchor[0] !== "number" ||
    typeof anchor[1] !== "number"
  ) {
    throw new Error(`Manifest pivot ${part}.${name} has no anchor`);
  }
  return { x, y, anchor: [anchor[0], anchor[1]] };
}

export function validateDollManifest(input: unknown): DollManifest {
  if (!isRecord(input) || !isRecord(input.parts)) {
    throw new Error("Doll manifest is not an object with parts");
  }
  const parts = {} as DollManifest["parts"];
  for (const [name, required] of Object.entries(REQUIRED_POINTS) as Array<
    [DollPartName, readonly string[]]
  >) {
    const raw = input.parts[name];
    if (!isRecord(raw)) throw new Error(`Doll manifest is missing part ${name}`);
    if (typeof raw.file !== "string" || typeof raw.width !== "number" || typeof raw.height !== "number") {
      throw new Error(`Doll manifest part ${name} is malformed`);
    }
    if (!isRecord(raw.points)) throw new Error(`Doll manifest part ${name} is missing its pivots`);
    const points: Record<string, ManifestPoint> = {};
    for (const pivot of required) {
      if (!(pivot in raw.points)) {
        throw new Error(`Doll manifest part ${name} is missing pivot ${pivot}`);
      }
      points[pivot] = readPoint(name, pivot, raw.points[pivot]);
    }
    (parts as Record<DollPartName, ManifestPart>)[name] = { file: raw.file, width: raw.width, height: raw.height, points };
  }

  const mitt = input.parts.sp_mitt as Record<string, unknown>;
  if (typeof mitt.wipe_radius !== "number" || !(mitt.wipe_radius > 0)) {
    throw new Error("Doll manifest sp_mitt.wipe_radius must be a positive number");
  }
  parts.sp_mitt = { ...parts.sp_mitt, wipe_radius: mitt.wipe_radius };

  if (!isRecord(input.render)) throw new Error("Doll manifest is missing its render block");
  const render: RenderAlphas = {
    body_alpha: alpha(input.render.body_alpha, "body_alpha"),
    face_alpha: alpha(input.render.face_alpha, "face_alpha"),
    mitt_alpha: alpha(
      mitt.suggested_alpha ?? input.render.mitt_alpha_default,
      "mitt alpha",
    ),
  };

  const order = Array.isArray(input.layer_order_back_to_front)
    ? input.layer_order_back_to_front.filter((item): item is string => typeof item === "string")
    : [];
  return { parts, render, layer_order_back_to_front: order };
}
