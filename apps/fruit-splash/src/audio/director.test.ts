import { describe, expect, it } from "vitest";
import { AudioDirector, bgmForScreen, cuesForSimEvent, FRENZY_DUCK_DB, sliceSfxFor } from "./director.ts";
import { dbToGain } from "./duck.ts";
import type { SimEvent } from "../game/sim.ts";

const sliced = (kind: "watermelon" | "banana" | "pineapple" | "starfruit"): SimEvent => ({
  type: "fruit_sliced", id: 1, kind, points: 10, x: 0, y: 0, angleRad: 0, handId: "hand_0_left", comboCount: 1,
});

describe("event -> audio cue mapping", () => {
  it("uses the Designer's -2.5 dB frenzy duck", () => {
    expect(FRENZY_DUCK_DB).toBe(-2.5);
  });
  it("maps fruit slices to the fruit's manifest sfx", () => {
    expect(sliceSfxFor("watermelon")).toBe("sfx_slice_juicy");
    expect(sliceSfxFor("strawberry")).toBe("sfx_slice_juicy");
    expect(sliceSfxFor("banana")).toBe("sfx_slice_crunch");
    expect(sliceSfxFor("pineapple")).toBe("sfx_slice_crunch");
    expect(cuesForSimEvent(sliced("banana"))).toEqual([{ type: "sfx", id: "sfx_slice_crunch" }]);
    expect(cuesForSimEvent(sliced("starfruit"))).toEqual([{ type: "sfx", id: "sfx_starfruit_frenzy" }]);
  });
  it("ducks on frenzy start and restores on frenzy end", () => {
    expect(cuesForSimEvent({ type: "starfruit_frenzy_started", durationMs: 5000 })).toEqual([{ type: "duck", db: -2.5 }]);
    expect(cuesForSimEvent({ type: "starfruit_frenzy_ended" })).toEqual([{ type: "unduck" }]);
  });
  it("ignores misses and wave spawns", () => {
    expect(cuesForSimEvent({ type: "fruit_missed", id: 1, kind: "orange" })).toEqual([]);
    expect(cuesForSimEvent({ type: "wave_spawned", kinds: ["orange"], shower: false })).toEqual([]);
  });
  it("chooses title vs gameplay BGM", () => {
    expect(bgmForScreen("title")).toBe("bgm_title_loop");
    expect(bgmForScreen("toddler")).toBe("bgm_gameplay_loop");
  });
});

class FakeEngine {
  played: string[] = [];
  loops: string[] = [];
  stopped: string[] = [];
  ducks: number[] = [];
  loaded = new Set<string>(["bgm_title_loop", "bgm_gameplay_loop"]);
  play(id: string): void { this.played.push(id); }
  loop(id: string) {
    if (!this.loaded.has(id)) return null;
    this.loops.push(id);
    return { setGain: () => undefined, stop: () => { this.stopped.push(id); } };
  }
  setMusicDuck(g: number): void { this.ducks.push(g); }
}

describe("AudioDirector", () => {
  it("plays sfx and applies duck gain", () => {
    const e = new FakeEngine();
    const d = new AudioDirector(e);
    d.simEvents([sliced("watermelon"), { type: "starfruit_frenzy_started", durationMs: 5000 }]);
    expect(e.played).toEqual(["sfx_slice_juicy"]);
    expect(e.ducks[0]).toBeCloseTo(dbToGain(-2.5), 10);
    expect(d.isDucked).toBe(true);
    d.simEvents([{ type: "starfruit_frenzy_ended" }]);
    expect(e.ducks[1]).toBe(1);
    expect(d.isDucked).toBe(false);
  });

  it("crossfades BGM only when the track changes", () => {
    const e = new FakeEngine();
    const d = new AudioDirector(e);
    d.playBgm("bgm_title_loop");
    d.playBgm("bgm_title_loop");
    d.playBgm("bgm_gameplay_loop");
    expect(e.loops).toEqual(["bgm_title_loop", "bgm_gameplay_loop"]);
    expect(e.stopped).toEqual(["bgm_title_loop"]);
  });

  it("retries BGM that was not loaded yet", () => {
    const e = new FakeEngine();
    e.loaded.delete("bgm_title_loop");
    const d = new AudioDirector(e);
    d.playBgm("bgm_title_loop");
    expect(d.currentBgm).toBeNull();
    e.loaded.add("bgm_title_loop");
    d.ensureBgm();
    expect(d.currentBgm).toBe("bgm_title_loop");
  });
});
