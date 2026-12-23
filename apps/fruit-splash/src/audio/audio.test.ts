import { describe, expect, it } from "vitest";
import { DuckMixer, dbToGain } from "./duck.ts";
import { isMuteKey, UnlockState } from "./unlock.ts";
import { pickSource, readManifest } from "./sources.ts";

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
    expect(u.triedGesture).toBe(true);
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
  it("recognises the M mute key", () => {
    expect(isMuteKey("m")).toBe(true);
    expect(isMuteKey("M")).toBe(true);
    expect(isMuteKey("n")).toBe(false);
  });
});

describe("duck mixer", () => {
  const run = (d: DuckMixer, ms: number): void => { for (let t = 0; t < ms; t += 16) d.update(16); };
  it("converts dB to gain", () => {
    expect(dbToGain(-6)).toBeCloseTo(0.501, 3);
    expect(dbToGain(0)).toBe(1);
  });
  it("a hold ducks music and low-passes until released", () => {
    const d = new DuckMixer();
    d.hold("pause", -6, { ambienceDb: -60, lowpassHz: 900 });
    run(d, 400);
    expect(d.musicGain).toBeCloseTo(dbToGain(-6), 3);
    expect(d.lowpassHz).toBeCloseTo(900, 0);
    expect(d.ambienceGain).toBeCloseTo(dbToGain(-60), 2);
    d.releaseHold("pause");
    run(d, 800);
    expect(d.musicGain).toBeCloseTo(1, 2);
    expect(d.lowpassHz).toBeGreaterThan(15000);
    expect(d.ambienceGain).toBeCloseTo(1, 2);
  });
  it("a timed duck holds for its duration then releases", () => {
    const d = new DuckMixer();
    d.trigger(-6, 1500, 600);
    run(d, 800);
    expect(d.musicGain).toBeCloseTo(dbToGain(-6), 2);
    run(d, 600);
    expect(d.musicGain).toBeCloseTo(dbToGain(-6), 2);
    run(d, 1600);
    expect(d.musicGain).toBeCloseTo(1, 2);
  });
  it("uses the strongest duck when several apply", () => {
    const d = new DuckMixer();
    d.hold("light", -3);
    d.hold("heavy", -12);
    run(d, 800);
    expect(d.musicGain).toBeCloseTo(dbToGain(-12), 2);
    d.releaseHold("heavy");
    run(d, 800);
    expect(d.musicGain).toBeCloseTo(dbToGain(-3), 2);
  });
});

describe("sound sources", () => {
  it("prefers ogg and falls back to m4a, with relative URLs", () => {
    expect(pickSource("sfx_slice_juicy", false, true)).toBe("audio/sfx_slice_juicy.ogg");
    expect(pickSource("sfx_slice_juicy", false, false)).toBe("audio/sfx_slice_juicy.m4a");
  });
  it("reads a kit manifest: bgm goes to the music bus", () => {
    const specs = readManifest({
      sounds: {
        bgm_title_loop: { kind: "bgm", loop: true, default_volume: 0.78 },
        sfx_ui_tap: { kind: "sfx", loop: false, default_volume: 0.7 },
        amb: { bus: "ambience", loop: true },
      },
    });
    expect(specs).toEqual([
      { id: "bgm_title_loop", loop: true, bus: "music", volume: 0.78 },
      { id: "sfx_ui_tap", loop: false, bus: "sfx", volume: 0.7 },
      { id: "amb", loop: true, bus: "ambience", volume: 1 },
    ]);
    expect(readManifest({})).toEqual([]);
  });
});
