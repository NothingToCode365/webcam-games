import { describe, expect, it } from "vitest";
import { AudioDirector, FakeAudioEngine } from "../../audio/director.ts";
import { GameRegistry } from "../../hub/registry.ts";
import { registerPlaceholderGames } from "../../hub/placeholder-games.ts";
import { JungleDodgeModule } from "./module.ts";
import { JungleDodgeAudio, jungleDodgeSoundSpecs, soundForEvent, JUNGLE_BGM } from "./audio.ts";
import {
  ART_SCALE,
  anchorNearX,
  baselineForDepth,
  depthAtY,
  fadeInAlpha,
  formatClock,
  laneCenterX,
  sortBackToFront,
} from "./projection.ts";
import type { JungleDodgeEvent } from "./sim.ts";

const obstacle = (kind: string, action: "duck" | "sidestep" = "sidestep") =>
  ({ id: 1, kind, action, blockedLanes: [], openSide: null }) as never;

describe("projection and depth sorting", () => {
  it("maps simulation depth to baseline y: 0 -> 640, 1 -> 950", () => {
    expect(baselineForDepth(0)).toBe(640);
    expect(baselineForDepth(1)).toBe(950);
    expect(depthAtY(950)).toBeCloseTo(0.75, 6);
  });

  it("lane centres match the Designer at the Action Line (555, 960, 1365)", () => {
    expect(laneCenterX(0, 950)).toBeCloseTo(555, 3);
    expect(laneCenterX(1, 950)).toBeCloseTo(960, 3);
    expect(laneCenterX(2, 950)).toBeCloseTo(1365, 3);
  });

  it("anchors barriers on their lane or span centre, gates on centre", () => {
    expect(anchorNearX("low_barrier_1lane", [2])).toBe(1500);
    expect(anchorNearX("low_barrier_2lane", [0, 1])).toBe(690);
    expect(anchorNearX("low_barrier_2lane", [1, 2])).toBe(1230);
    expect(anchorNearX("crouch_gate", [])).toBe(960);
    expect(anchorNearX("split_gate_left_open", [])).toBe(960);
  });

  it("uses the Designer art scales", () => {
    expect(ART_SCALE.crouch_gate).toBe(1.08);
    expect(ART_SCALE.low_barrier_1lane).toBe(0.95);
    expect(ART_SCALE.split_gate_right_open).toBe(1);
  });

  it("sorts back-to-front (smaller baseline y first) and is stable", () => {
    const items = [
      { id: 1, baselineY: 900 },
      { id: 2, baselineY: 650 },
      { id: 3, baselineY: 900 },
      { id: 4, baselineY: 780 },
    ];
    expect(sortBackToFront(items).map((i) => i.id)).toEqual([2, 4, 1, 3]);
    expect(items[0]!.id).toBe(1);
  });

  it("fades obstacles in over the first 40 px", () => {
    expect(fadeInAlpha(640)).toBe(0);
    expect(fadeInAlpha(660)).toBeCloseTo(0.5);
    expect(fadeInAlpha(700)).toBe(1);
  });

  it("formats the timer as M:SS", () => {
    expect(formatClock(60_000)).toBe("1:00");
    expect(formatClock(41_200)).toBe("0:42");
    expect(formatClock(0)).toBe("0:00");
  });
});

describe("Jungle Dodge audio mapping", () => {
  it("prefixes kit ids with the folder so files resolve under audio/jungle-dodge/", () => {
    const specs = jungleDodgeSoundSpecs();
    expect(specs.map((s) => s.id).sort()).toEqual(
      ["bgm_jungle_dodge_loop", "sfx_bonk_hit", "sfx_dodge_clean", "sfx_duck_clean", "sfx_gate_whoosh", "sfx_streak_up", "sfx_warning_cue"].map((s) => "jungle-dodge/" + s).sort(),
    );
    expect(specs.find((s) => s.id === JUNGLE_BGM)?.bus).toBe("music");
  });

  it("maps events to Designer's SFX", () => {
    expect(soundForEvent({ type: "telegraph", obstacle: obstacle("crouch_gate"), cue: "cue_duck_down" })).toBe("jungle-dodge/sfx_warning_cue");
    expect(soundForEvent({ type: "obstacle_cleared", obstacle: obstacle("crouch_gate"), action: "duck", points: 10, streak: 1 })).toBe("jungle-dodge/sfx_duck_clean");
    expect(soundForEvent({ type: "obstacle_cleared", obstacle: obstacle("low_barrier_1lane"), action: "sidestep", points: 10, streak: 1 })).toBe("jungle-dodge/sfx_dodge_clean");
    expect(soundForEvent({ type: "obstacle_hit", obstacle: obstacle("low_barrier_1lane") })).toBe("jungle-dodge/sfx_bonk_hit");
    expect(soundForEvent({ type: "streak_milestone", streak: 5 })).toBe("jungle-dodge/sfx_streak_up");
    expect(soundForEvent({ type: "obstacle_spawned", obstacle: obstacle("crouch_gate") })).toBeNull();
  });

  it("plays through the director only when loaded, and stays silent when muted-safe no-op otherwise", () => {
    const engine = new FakeAudioEngine();
    const audio = new AudioDirector(engine);
    const kit = new JungleDodgeAudio(audio);
    const e: JungleDodgeEvent = { type: "streak_milestone", streak: 5 };
    kit.handle(e);
    expect(engine.plays).toEqual([]);
    engine.loadedIds = ["jungle-dodge/sfx_streak_up"];
    kit.handle(e);
    expect(engine.plays).toEqual(["jungle-dodge/sfx_streak_up"]);
  });
});

describe("Jungle Dodge module registration", () => {
  it("replaces the obstacle-course placeholder and is ready", () => {
    const reg = registerPlaceholderGames(new GameRegistry());
    expect(reg.get("obstacle-course")?.status).toBe("coming-soon");
    reg.replace(new JungleDodgeModule());
    const mod = reg.get("obstacle-course")!;
    expect(mod.status).toBe("ready");
    expect(mod.title).toBe("Jungle Dodge");
    expect(reg.list()).toHaveLength(4);
    expect(reg.get("relay")?.status).toBe("coming-soon");
  });
});
