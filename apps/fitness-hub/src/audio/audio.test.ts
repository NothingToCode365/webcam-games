import { describe, expect, it } from "vitest";
import { CUE_SOUNDS } from "./cues.ts";
import { AudioDirector, FakeAudioEngine } from "./director.ts";
import { DuckMixer, dbToGain } from "./duck.ts";
import { pickSource, readManifest } from "./sources.ts";
import { UnlockState, isMuteKey } from "./unlock.ts";
import hubManifest from "../../public/audio/manifest.json" with { type: "json" };

describe("unlock state", () => {
  it("starts locked while the context is suspended", () => {
    const u = new UnlockState("suspended");
    expect(u.unlocked).toBe(false);
  });
  it("unlocks on a gesture", () => {
    const u = new UnlockState("suspended");
    u.gesture();
    expect(u.unlocked).toBe(true);
  });
  it("follows the context state", () => {
    const u = new UnlockState("running");
    expect(u.unlocked).toBe(true);
    u.contextState("suspended");
    expect(u.unlocked).toBe(false);
  });
  it("recognises M as mute", () => {
    expect(isMuteKey("m")).toBe(true);
    expect(isMuteKey("M")).toBe(true);
    expect(isMuteKey("p")).toBe(false);
  });
});

describe("AudioDirector", () => {
  const loaded = (): FakeAudioEngine => {
    const e = new FakeAudioEngine();
    e.loadedIds = readManifest(hubManifest).map((s) => s.id);
    return e;
  };

  it("unlocks the engine on a gesture", () => {
    const e = new FakeAudioEngine();
    const d = new AudioDirector(e);
    expect(d.unlock.unlocked).toBe(false);
    d.gesture();
    expect(e.resumed).toBe(1);
    expect(d.unlock.unlocked).toBe(true);
  });

  it("toggles mute with M only", () => {
    const e = new FakeAudioEngine();
    const d = new AudioDirector(e);
    expect(d.key("m")).toBe(true);
    expect(d.muted).toBe(true);
    expect(d.key("M")).toBe(true);
    expect(d.muted).toBe(false);
    expect(d.key("Enter")).toBe(false);
  });

  it("maps standard cues to the Designer's hub sounds", () => {
    const e = loaded();
    const d = new AudioDirector(e);
    d.cue("ui_confirm");
    d.cue("ui_back");
    d.cue("calibrated");
    d.cue("countdown_go");
    d.cue("round_over");
    expect(e.plays).toEqual(["sfx_hub_select", "sfx_hub_back", "sfx_calib_lock", "sfx_countdown_go", "sfx_challenge_complete"]);
  });

  it("plays the combined 3-2-1 clip only on the '3' tick", () => {
    const e = loaded();
    const d = new AudioDirector(e);
    expect(d.cue("countdown_tick", { step: "3" })).toBe(true);
    expect(d.cue("countdown_tick", { step: "2" })).toBe(false);
    expect(d.cue("countdown_tick", { step: "1" })).toBe(false);
    expect(e.plays).toEqual(["sfx_countdown_321"]);
  });

  it("is a silent no-op for cues whose sound is not loaded", () => {
    const e = new FakeAudioEngine();
    const d = new AudioDirector(e);
    for (const cue of Object.keys(CUE_SOUNDS)) expect(d.cue(cue)).toBe(false);
    expect(d.cue("sfx_not_in_kit")).toBe(false);
    expect(e.plays).toEqual([]);
    expect(d.history).toHaveLength(Object.keys(CUE_SOUNDS).length + 1);
  });

  it("plays a raw sound id when loaded", () => {
    const e = loaded();
    const d = new AudioDirector(e);
    expect(d.cue("sfx_rank_up")).toBe(true);
    expect(e.plays).toEqual(["sfx_rank_up"]);
  });

  it("starts music loops and ignores missing tracks", () => {
    const e = loaded();
    const d = new AudioDirector(e);
    d.music("bgm_hub_loop");
    d.music("bgm_missing");
    expect(e.loops).toEqual(["bgm_hub_loop"]);
  });

  it("applies named duck holds to the engine", () => {
    const e = loaded();
    const d = new AudioDirector(e);
    d.holdDuck("pause", -8, { lowpassHz: 1200 });
    for (let t = 0; t < 500; t += 16) d.update(16);
    expect(e.musicDuck![0]).toBeCloseTo(dbToGain(-8), 2);
    expect(e.musicDuck![1]).toBeCloseTo(1200, 0);
    d.releaseDuck("pause");
    for (let t = 0; t < 1000; t += 16) d.update(16);
    expect(e.musicDuck![0]).toBeCloseTo(1, 2);
  });
});

describe("duck mixer", () => {
  const run = (d: DuckMixer, ms: number): void => { for (let t = 0; t < ms; t += 16) d.update(16); };
  it("a timed duck holds then releases", () => {
    const d = new DuckMixer();
    d.trigger(-6, 1000, 400);
    run(d, 500);
    expect(d.musicGain).toBeCloseTo(dbToGain(-6), 2);
    run(d, 2000);
    expect(d.musicGain).toBeCloseTo(1, 2);
  });
  it("the strongest duck wins", () => {
    const d = new DuckMixer();
    d.hold("a", -3);
    d.hold("b", -12);
    run(d, 800);
    expect(d.musicGain).toBeCloseTo(dbToGain(-12), 2);
  });
});

describe("sources", () => {
  it("reads the Designer's hub manifest with bgm on the music bus", () => {
    const specs = readManifest(hubManifest);
    expect(specs).toHaveLength(9);
    expect(specs.find((s) => s.id === "bgm_hub_loop")).toMatchObject({ bus: "music", loop: true });
    expect(pickSource("sfx_countdown_go", false, true)).toBe("audio/sfx_countdown_go.ogg");
  });
});
