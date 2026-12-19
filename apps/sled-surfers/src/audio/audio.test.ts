import { describe, expect, it } from "vitest";
import { AUDIO } from "../game/config.ts";
import { CoinCombo, soundForEvent } from "./mapping.ts";
import { carveParams, intensityGain, speed01, windGain } from "./speed-mix.ts";
import { DuckMixer, dbToGain } from "./duck.ts";
import { UnlockState } from "./unlock.ts";
import { pickSource } from "./sources.ts";

describe("event-to-sound mapping", () => {
  it("maps pickups, bonks, ramps and flow events through the manifest", () => {
    expect(soundForEvent({ type: "gem" })?.id).toBe("sfx_gem");
    expect(soundForEvent({ type: "bonk", kind: "pine" })?.id).toBe("sfx_bump");
    expect(soundForEvent({ type: "bonk", kind: "snowplow" })?.id).toBe("sfx_bump_big");
    expect(soundForEvent({ type: "ramp" })?.id).toBe("sfx_ramp_launch");
    expect(soundForEvent({ type: "land" })?.id).toBe("sfx_land");
    expect(soundForEvent({ type: "newBest" })?.id).toBe("sfx_new_best");
    expect(soundForEvent({ type: "go" })?.id).toBe("sfx_go_sting");
    expect(soundForEvent({ type: "pause" })?.id).toBe("sfx_pause_in");
    expect(soundForEvent({ type: "resume" })?.id).toBe("sfx_pause_out");
    expect(soundForEvent({ type: "armsLost" })?.id).toBe("sfx_tracking_lost");
    expect(soundForEvent({ type: "slowmo" })?.id).toBe("sfx_slowmo_in");
    expect(soundForEvent({ type: "armsFound" })?.id).toBe("sfx_tracking_found");
  });
  it("uses the manifest default volume", () => {
    expect(soundForEvent({ type: "gem" })?.volume).toBe(0.7);
  });
  it("steps coins up through four pitches within 700 ms, and resets after a gap", () => {
    const c = new CoinCombo();
    expect(c.next(0)).toBe("sfx_coin_1");
    expect(c.next(300)).toBe("sfx_coin_2");
    expect(c.next(900)).toBe("sfx_coin_3");
    expect(c.next(1500)).toBe("sfx_coin_4");
    expect(c.next(2000)).toBe("sfx_coin_4");
    expect(c.next(2800)).toBe("sfx_coin_1");
  });
});

describe("speed mix", () => {
  it("maps the game's real MPH range to 0..1", () => {
    expect(speed01(AUDIO.speedMinMph)).toBe(0);
    expect(speed01(AUDIO.speedMaxMph)).toBe(1);
    expect(speed01(0)).toBe(0);
    expect(speed01(500)).toBe(1);
    expect(speed01((AUDIO.speedMinMph + AUDIO.speedMaxMph) / 2)).toBeCloseTo(0.5, 6);
  });
  it("intensity stem is silent below 0.35 and reaches 0.8 at top speed", () => {
    expect(intensityGain(0)).toBe(0);
    expect(intensityGain(0.35)).toBe(0);
    expect(intensityGain(1)).toBeCloseTo(0.8, 6);
    expect(intensityGain(0.675)).toBeCloseTo(0.4, 6);
  });
  it("wind is silent below 0.5 and reaches 0.35 at top speed", () => {
    expect(windGain(0.5)).toBe(0);
    expect(windGain(1)).toBeCloseTo(0.35, 6);
  });
  it("carve rate and volume follow speed and steer", () => {
    const slow = carveParams(0, 0);
    const fast = carveParams(1, 0);
    expect(slow.rate).toBeCloseTo(0.85, 6);
    expect(fast.rate).toBeCloseTo(1.3, 6);
    expect(slow.volume).toBeCloseTo(0.2, 6);
    expect(fast.volume).toBeCloseTo(0.6, 6);
    expect(carveParams(1, 1).volume).toBeCloseTo(0.6 * 1.15, 6);
  });
});

describe("duck logic", () => {
  it("converts dB to gain", () => {
    expect(dbToGain(-6)).toBeCloseTo(0.501, 3);
    expect(dbToGain(0)).toBe(1);
  });
  it("pause ducks music by 6 dB with a 900 Hz low-pass and restores on resume", () => {
    const d = new DuckMixer();
    d.setPaused(true);
    for (let t = 0; t < 400; t += 16) d.update(16);
    expect(d.musicGain).toBeCloseTo(dbToGain(-6), 3);
    expect(d.lowpassHz).toBeCloseTo(900, 0);
    expect(d.ambienceGain).toBeCloseTo(0, 2);
    d.setPaused(false);
    for (let t = 0; t < 600; t += 16) d.update(16);
    expect(d.musicGain).toBeCloseTo(1, 2);
    expect(d.lowpassHz).toBeGreaterThan(15000);
    expect(d.ambienceGain).toBeCloseTo(1, 2);
  });
  it("new best ducks by 6 dB for the fanfare then releases", () => {
    const d = new DuckMixer();
    d.trigger("newBest", 1500);
    for (let t = 0; t < 200; t += 16) d.update(16);
    expect(d.musicGain).toBeCloseTo(dbToGain(-6), 2);
    for (let t = 0; t < 1300; t += 16) d.update(16);
    expect(d.musicGain).toBeCloseTo(dbToGain(-6), 2);
    for (let t = 0; t < 1200; t += 16) d.update(16);
    expect(d.musicGain).toBeCloseTo(1, 2);
  });
  it("slow-motion ducks music and ambience by 3 dB with a 2 kHz low-pass", () => {
    const d = new DuckMixer();
    d.setSlowmo(true);
    for (let t = 0; t < 600; t += 16) d.update(16);
    expect(d.musicGain).toBeCloseTo(dbToGain(-3), 2);
    expect(d.ambienceGain).toBeCloseTo(dbToGain(-3), 2);
    expect(d.lowpassHz).toBeCloseTo(2000, 0);
  });
  it("uses the strongest duck when several apply", () => {
    const d = new DuckMixer();
    d.setSlowmo(true);
    d.setPaused(true);
    for (let t = 0; t < 600; t += 16) d.update(16);
    expect(d.musicGain).toBeCloseTo(dbToGain(-6), 2);
  });
});

describe("unlock state", () => {
  it("starts locked when the context is suspended and shows the prompt on the title", () => {
    const u = new UnlockState("suspended");
    expect(u.unlocked).toBe(false);
    expect(u.showPrompt("title")).toBe(true);
    expect(u.showPrompt("playing")).toBe(false);
  });
  it("unlocks on a gesture and hides the prompt", () => {
    const u = new UnlockState("suspended");
    u.gesture();
    expect(u.unlocked).toBe(true);
    expect(u.showPrompt("title")).toBe(false);
  });
  it("follows the context state, including autoplay allowed", () => {
    const u = new UnlockState("running");
    expect(u.unlocked).toBe(true);
    u.contextState("suspended");
    expect(u.unlocked).toBe(false);
    u.contextState("running");
    expect(u.unlocked).toBe(true);
  });
});

describe("source selection", () => {
  it("prefers ogg, falls back to m4a, and uses ogg for loops when ogg works", () => {
    expect(pickSource("sfx_gem", false, true)).toBe("/audio/sfx_gem.ogg");
    expect(pickSource("sfx_gem", false, false)).toBe("/audio/sfx_gem.m4a");
    expect(pickSource("bgm_title_loop", true, true)).toBe("/audio/bgm_title_loop.ogg");
  });
});
