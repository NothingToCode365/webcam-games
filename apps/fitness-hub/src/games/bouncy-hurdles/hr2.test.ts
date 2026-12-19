import { describe, expect, it } from "vitest";
import { FAR_Y, JUMP_LINE_Y, depthForY, fadeInAlpha, scaleForY, sortBackToFront, yForGap } from "./projection.ts";
import { bouncyHurdlesSoundSpecs, soundForEvent } from "./audio.ts";
import { BouncyHurdlesModule } from "./module.ts";
import { GameRegistry } from "../../hub/registry.ts";
import { registerPlaceholderGames } from "../../hub/placeholder-games.ts";
import type { BouncyHurdlesEvent } from "./sim.ts";
import type { HurdleSpec } from "./track.ts";

const hurdle = (kind: "standard" | "gold"): HurdleSpec => ({ index: 0, number: 1, kind, distanceUnits: 1 });

describe("projection", () => {
  it("maps gap to screen y: far edge, Jump Line, and beyond", () => {
    expect(yForGap(1)).toBe(FAR_Y);
    expect(yForGap(0)).toBe(JUMP_LINE_Y);
    expect(yForGap(-0.2)).toBeGreaterThan(JUMP_LINE_Y);
    expect(yForGap(0.5)).toBeGreaterThan(FAR_Y);
    expect(yForGap(0.5)).toBeLessThan(JUMP_LINE_Y);
  });

  it("scale grows toward the camera and depth increases with y", () => {
    expect(scaleForY(700)).toBeLessThan(scaleForY(950));
    expect(scaleForY(950)).toBeCloseTo(1, 6);
    expect(depthForY(700)).toBeLessThan(depthForY(1000));
    expect(scaleForY(560)).toBeGreaterThanOrEqual(0.12);
  });

  it("fades in from the far edge", () => {
    expect(fadeInAlpha(FAR_Y)).toBe(0);
    expect(fadeInAlpha(FAR_Y + 100)).toBe(1);
  });

  it("sorts hurdles back-to-front", () => {
    const items = [{ id: "a", baselineY: 900 }, { id: "b", baselineY: 650 }, { id: "c", baselineY: 800 }];
    expect(sortBackToFront(items).map((i) => i.id)).toEqual(["b", "c", "a"]);
    expect(items[0]!.id).toBe("a");
  });
});

describe("audio mapping", () => {
  it("maps events to kit sounds", () => {
    const h = hurdle("standard");
    expect(soundForEvent({ type: "hurdle_approaching", runnerId: "p1", hurdle: h })).toBe("bouncy-hurdles/sfx_jump_cue");
    expect(soundForEvent({ type: "jump_started", runnerId: "p1" })).toBe("bouncy-hurdles/sfx_jump_boing");
    expect(soundForEvent({ type: "hurdle_cleared", runnerId: "p1", hurdle: h, perfect: false, streak: 1, points: 10 })).toBe("bouncy-hurdles/sfx_hurdle_clear");
    expect(soundForEvent({ type: "hurdle_cleared", runnerId: "p1", hurdle: hurdle("gold"), perfect: true, streak: 1, points: 25 })).toBe("bouncy-hurdles/sfx_gold_hurdle_clear");
    expect(soundForEvent({ type: "hurdle_stumbled", runnerId: "p1", hurdle: h })).toBe("bouncy-hurdles/sfx_hurdle_knock");
    const fin = { type: "race_finished", runnerId: "p1", summary: {} } as unknown as BouncyHurdlesEvent;
    expect(soundForEvent(fin)).toBe("bouncy-hurdles/sfx_finish_fanfare");
    expect(soundForEvent({ type: "milestone", runnerId: "p1", milestone: "halfway", hurdleNumber: 5 })).toBeNull();
  });

  it("loads the kit manifest with folder-prefixed ids and a looping music track", () => {
    const specs = bouncyHurdlesSoundSpecs();
    expect(specs.length).toBe(7);
    const bgm = specs.find((s) => s.id === "bouncy-hurdles/bgm_bouncy_hurdles_loop");
    expect(bgm?.bus).toBe("music");
    expect(bgm?.loop).toBe(true);
  });
});

describe("module registration", () => {
  it("replaces the hurdle-race placeholder with a ready Bouncy Hurdles module", () => {
    const reg = registerPlaceholderGames(new GameRegistry());
    expect(reg.get("hurdle-race")?.status).toBe("coming-soon");
    reg.replace(new BouncyHurdlesModule());
    const m = reg.get("hurdle-race");
    expect(m?.status).toBe("ready");
    expect(m?.title).toBe("Bouncy Hurdles");
  });
});
