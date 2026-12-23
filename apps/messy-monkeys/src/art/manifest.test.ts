import manifestText from "../../public/art/sponge/manifest.json?raw";
import { describe, expect, it } from "vitest";
import { validateDollManifest } from "./manifest.ts";

type Raw = {
  parts: Record<string, Record<string, unknown> & { points: Record<string, unknown> }>;
  render?: Record<string, unknown>;
};

function realManifest(): Raw {
  return JSON.parse(manifestText) as Raw;
}

function without(part: string, point?: string): unknown {
  const manifest = realManifest();
  if (point) delete manifest.parts[part].points[point];
  else delete manifest.parts[part];
  return manifest;
}

describe("Sponge Buddy manifest validation", () => {
  it("accepts the Designer's manifest: parts, pivots, render alphas, and the mitt wipe circle", () => {
    const manifest = validateDollManifest(realManifest());
    expect(manifest.parts.sp_torso.file).toBe("sp_torso.png");
    expect(manifest.parts.sp_upper_arm.points.shoulder.anchor).toEqual([0.5, 0.2574]);
    expect(manifest.parts.sp_mitt.points.wrist.anchor).toEqual([0.4333, 0.1515]);
    expect(manifest.parts.sp_mitt.points.wipe_center).toMatchObject({ x: 78, y: 116 });
    expect(manifest.parts.sp_mitt.wipe_radius).toBe(70);
    expect(manifest.render).toEqual({ body_alpha: 0.65, face_alpha: 1, mitt_alpha: 0.9 });
    expect(manifest.layer_order_back_to_front.at(-1)).toBe("sp_mitt (right)");
  });

  it("rejects a manifest with a missing part", () => {
    for (const part of ["sp_torso", "sp_mitt", "sp_face_happy", "sp_head_base", "sp_forearm"]) {
      expect(() => validateDollManifest(without(part))).toThrow(/missing part/i);
    }
  });

  it("rejects a manifest with a missing pivot", () => {
    expect(() => validateDollManifest(without("sp_upper_arm", "elbow"))).toThrow(/pivot/i);
    expect(() => validateDollManifest(without("sp_torso", "shoulder_right"))).toThrow(/pivot/i);
    expect(() => validateDollManifest(without("sp_mitt", "wrist"))).toThrow(/pivot/i);
    expect(() => validateDollManifest(without("sp_mitt", "wipe_center"))).toThrow(/pivot/i);
    expect(() => validateDollManifest(without("sp_head_base", "neck"))).toThrow(/pivot/i);
  });

  it("rejects a mitt without a positive wipe_radius", () => {
    const missing = realManifest();
    delete missing.parts.sp_mitt.wipe_radius;
    expect(() => validateDollManifest(missing)).toThrow(/wipe_radius/);
    const zero = realManifest();
    zero.parts.sp_mitt.wipe_radius = 0;
    expect(() => validateDollManifest(zero)).toThrow(/wipe_radius/);
  });

  it("rejects a manifest without render alphas", () => {
    const missing = realManifest();
    delete missing.render;
    expect(() => validateDollManifest(missing)).toThrow(/render/);
    const bad = realManifest();
    if (bad.render) bad.render.body_alpha = "half";
    expect(() => validateDollManifest(bad)).toThrow(/render/);
  });

  it("rejects input that is not a manifest", () => {
    expect(() => validateDollManifest(null)).toThrow();
    expect(() => validateDollManifest("{}")).toThrow();
    expect(() => validateDollManifest({ parts: {} })).toThrow();
  });
});
