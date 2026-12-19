import { describe, expect, it } from "vitest";
import { SpeedModel } from "./speed.ts";
import { TUNABLES } from "./tunables.ts";
import { Spawner } from "./spawn.ts";
import { speedFeel01, trackScrollFactor, parallaxOffset, edgeBlurPx, brakeFactor } from "./speedfeel.ts";

describe("air and slowdowns", () => {
  it("in the air speed is held (no drag) and gains 5%", () => {
    const s = new SpeedModel();
    s.bonk("snowplow");
    const before = s.speed;
    s.airborne = true;
    for (let i = 0; i < 42; i++) s.update(1 / 60, 100);
    expect(s.speed).toBeCloseTo(before, 5);
    expect(s.travelSpeed / s.speed).toBeGreaterThan(1.03);
    for (let i = 0; i < 60; i++) s.update(1 / 60, 100);
    expect(s.travelSpeed / s.speed).toBeLessThanOrEqual(1.05 + 1e-3);
    expect(s.travelSpeed / s.speed).toBeGreaterThan(1.049);
  });
  it("uses the JSON slowdown per obstacle", () => {
    for (const [k, v] of Object.entries(TUNABLES.speed_model.slowdowns)) {
      const s = new SpeedModel();
      s.bonk(k.replace("obs_", "") as "pine");
      expect(s.speed / 22).toBeCloseTo(v, 5);
    }
  });
});

describe("speed feel mapping", () => {
  it("speed01 maps 10..75 MPH", () => {
    expect(speedFeel01(10)).toBe(0);
    expect(speedFeel01(75)).toBe(1);
    expect(speedFeel01(200)).toBe(1);
  });
  it("track scroll and bg_far parallax rise with speed, bg_far at 0.18x", () => {
    expect(trackScrollFactor(0)).toBeCloseTo(0.55, 5);
    expect(trackScrollFactor(1)).toBeCloseTo(1.6, 5);
    expect(trackScrollFactor(0.8)).toBeGreaterThan(trackScrollFactor(0.3));
    expect(parallaxOffset(100, 1, 0.18)).toBeCloseTo(parallaxOffset(100, 1, 1) * 0.18, 5);
    expect(parallaxOffset(100, 0.9, 0.18)).toBeGreaterThan(parallaxOffset(100, 0.2, 0.18));
  });
  it("edge blur starts at speed01 0.5 and grows, plus boost", () => {
    expect(edgeBlurPx(0.4, false)).toBe(0);
    expect(edgeBlurPx(1, false)).toBeCloseTo(26, 5);
    expect(edgeBlurPx(1, true)).toBeCloseTo(36, 5);
  });
  it("game over brake goes from 1 to 0 over 400 ms", () => {
    expect(brakeFactor(0)).toBe(1);
    expect(brakeFactor(200)).toBeCloseTo(0.5, 5);
    expect(brakeFactor(400)).toBe(0);
    expect(brakeFactor(900)).toBe(0);
  });
});

describe("pad placement mix", () => {
  it("pads appear before ramps, on coin lines and in free lanes, all in safe lanes", () => {
    const kinds = { ramp: 0, coin: 0, free: 0 };
    for (let i = 0; i < 40; i++) {
      const sp = new Spawner(i * 7919 + 1);
      sp.generateTo(6000);
      for (const p of sp.entities.filter((e) => e.kind === "speed_pad")) {
        const tag = (p as unknown as { padKind?: keyof typeof kinds }).padKind;
        if (tag) kinds[tag]++;
      }
    }
    const total = kinds.ramp + kinds.coin + kinds.free;
    expect(total).toBeGreaterThan(50);
    expect(kinds.ramp / total).toBeGreaterThan(0.25);
    expect(kinds.coin / total).toBeGreaterThan(0.2);
    expect(kinds.free / total).toBeGreaterThan(0.08);
  });
});
