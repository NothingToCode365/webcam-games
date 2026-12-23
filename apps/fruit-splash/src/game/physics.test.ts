import { describe, expect, it } from "vitest";
import { effectiveGravity, gravityProfile, halfGone, splitHalves, stepHalf, stepProjectile, type Body } from "./physics.ts";
import { TUNABLES } from "./tunables.ts";

const body = (vy: number): Body => ({ x: 0, y: 500, vx: 100, vy, rotation: 0, spin: 1 });

describe("apex hang", () => {
  it("uses Designer scales: 0.68 toddler, 0.82 arcade", () => {
    expect(TUNABLES.physics.toddler_endless.apex_hang_gravity_scale).toBe(0.68);
    expect(TUNABLES.physics.arcade_60s.apex_hang_gravity_scale).toBe(0.82);
  });

  it("scales gravity only inside the apex band", () => {
    const g = gravityProfile(TUNABLES.physics.toddler_endless);
    expect(effectiveGravity(0, g)).toBeCloseTo(640 * 0.68, 10);
    expect(effectiveGravity(-160, g)).toBeCloseTo(640 * 0.68, 10);
    expect(effectiveGravity(160.1, g)).toBe(640);
    expect(effectiveGravity(-900, g)).toBe(640);
    const a = gravityProfile(TUNABLES.physics.arcade_60s);
    expect(effectiveGravity(100, a)).toBeCloseTo(820 * 0.82, 10);
    expect(effectiveGravity(141, a)).toBe(820);
  });

  it("a fruit near the apex falls slower than one far from it", () => {
    const g = gravityProfile(TUNABLES.physics.toddler_endless);
    const near = stepProjectile(body(0), 100, g);
    const far = stepProjectile(body(-600), 100, g);
    expect(near.vy - 0).toBeCloseTo(640 * 0.68 * 0.1, 6);
    expect(far.vy - -600).toBeCloseTo(640 * 0.1, 6);
  });

  it("hang makes the fruit spend longer near the top than plain gravity", () => {
    const g = gravityProfile(TUNABLES.physics.toddler_endless);
    const simulate = (hang: boolean) => {
      const b = body(-950);
      const prof = hang ? g : { ...g, apexScale: 1 };
      let inBandMs = 0;
      for (let t = 0; t < 4000; t += 10) {
        stepProjectile(b, 10, prof);
        if (Math.abs(b.vy) <= g.apexBand) inBandMs += 10;
      }
      return inBandMs;
    };
    expect(simulate(true)).toBeGreaterThan(simulate(false) * 1.3);
  });

  it("updates position and rotation", () => {
    const g = gravityProfile(TUNABLES.physics.arcade_60s);
    const b = stepProjectile(body(-1000), 50, g);
    expect(b.x).toBeCloseTo(5, 10);
    expect(b.rotation).toBeCloseTo(0.05, 10);
    expect(b.y).toBeLessThan(500);
  });
});

describe("sliced halves", () => {
  const src: Body = { x: 800, y: 400, vx: 0, vy: -200, rotation: 0.3, spin: 0 };

  it("a vertical slice splits halves left and right with -/+175 and -120 up", () => {
    const [l, r] = splitHalves(src, Math.PI / 2);
    expect(l.vx).toBeCloseTo(-175, 6);
    expect(r.vx).toBeCloseTo(175, 6);
    expect(l.vy).toBeCloseTo(-320, 6);
    expect(r.vy).toBeCloseTo(-320, 6);
  });

  it("a horizontal slice splits halves up and down along the slice normal", () => {
    const [l, r] = splitHalves(src, 0);
    expect(l.vx).toBeCloseTo(0, 6);
    expect(r.vx).toBeCloseTo(0, 6);
    // the two halves separate vertically, 350 px/s apart, symmetric about the -120 impulse
    expect(Math.abs(l.vy - r.vy)).toBeCloseTo(350, 6);
    expect((l.vy + r.vy) / 2).toBeCloseTo(-320, 6);
  });

  it("separation speed is 175 px/s perpendicular to any slice angle", () => {
    for (const a of [0.3, 1.1, 2.4, -0.8]) {
      const [l, r] = splitHalves(src, a);
      const dx = r.vx - l.vx, dy = r.vy - l.vy;
      expect(Math.hypot(dx, dy)).toBeCloseTo(350, 6);
      expect(dx * Math.cos(a) + dy * Math.sin(a)).toBeCloseTo(0, 6);
    }
  });

  it("halves spin in opposite directions at 220 deg/s", () => {
    const [l, r] = splitHalves(src, 0);
    expect(l.spin).toBeCloseTo((-220 * Math.PI) / 180, 10);
    expect(r.spin).toBeCloseTo((220 * Math.PI) / 180, 10);
  });

  it("halves fall, fade from y 960 and are gone by the bottom", () => {
    const [, r] = splitHalves(src, 0);
    let sawFade = false;
    for (let i = 0; i < 1000 && !halfGone(r); i++) {
      stepHalf(r, 16, 820);
      if (r.y >= 960 && r.vy > 0 && r.alpha < 1) sawFade = true;
      if (r.y < 960) expect(r.alpha).toBe(1);
    }
    expect(sawFade).toBe(true);
    expect(halfGone(r)).toBe(true);
  });
});
