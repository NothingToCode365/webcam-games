import { describe, expect, it } from "vitest";
import { coconutKickSoundSpecs, soundsForEvent } from "./audio.ts";
import { ballDisplayScale, flightScale, formatCountdown, shadowScale, streakBadge } from "./projection.ts";
import { CoconutKickModule } from "./module.ts";
import { GameRegistry } from "../../hub/registry.ts";
import { JungleDodgeModule } from "../jungle-dodge/module.ts";
import { BouncyHurdlesModule } from "../bouncy-hurdles/module.ts";
import { PassTheBananaModule } from "../pass-the-banana/module.ts";
import { registerPlaceholderGames } from "../../hub/placeholder-games.ts";
import { TUNABLES } from "./tunables.ts";
import type { CoconutKickEvent, CoconutKickSummary } from "./sim.ts";

const summary = {} as CoconutKickSummary;
const hit = (targetType: "standard" | "moving" | "gold_bonus", isGolden = false): CoconutKickEvent => ({
  type: "target_hit",
  ballId: 1,
  targetId: 1,
  targetType,
  points: 5,
  basePoints: 5,
  multiplier: 1,
  streak: 1,
  isGolden,
  x: 0,
  y: 0,
});

describe("KB-2 audio mapping", () => {
  it("maps kick events to kit sounds", () => {
    const p = "coconut-kick/";
    expect(soundsForEvent({ type: "kick_launched", ballId: 1, foot: "right", power01: 0.5, aimDir: 0, aimAssisted: false, targetId: null, golden: false, flightTimeS: 0.4 })).toEqual([p + "sfx_kick_thump"]);
    expect(soundsForEvent(hit("standard"))).toEqual([p + "sfx_target_pop_5"]);
    expect(soundsForEvent(hit("moving"))).toEqual([p + "sfx_target_pop_10"]);
    expect(soundsForEvent(hit("standard", true))).toEqual([p + "sfx_target_pop_10"]);
    expect(soundsForEvent(hit("gold_bonus"))).toEqual([p + "sfx_bonus_50_fanfare"]);
    expect(soundsForEvent({ type: "kick_miss", ballId: 1, golden: false })).toEqual([p + "sfx_ball_bounce"]);
    expect(soundsForEvent({ type: "streak_milestone", streak: 2, multiplier: 1.5, badgeText: "x2" })).toEqual([p + "sfx_combo_cheer"]);
    expect(soundsForEvent({ type: "finale_started" })).toEqual([p + "sfx_combo_cheer"]);
    expect(soundsForEvent({ type: "round_over", summary })).toEqual(["sfx_challenge_complete"]);
    expect(soundsForEvent({ type: "ball_ready", ballId: 1, golden: false, teeX: 760 })).toEqual([]);
  });

  it("loads the kit manifest with folder-prefixed ids and looping music", () => {
    const specs = coconutKickSoundSpecs();
    expect(specs.length).toBe(7);
    const bgm = specs.find((s) => s.id === "coconut-kick/bgm_coconut_kick_loop");
    expect(bgm?.bus).toBe("music");
    expect(bgm?.loop).toBe(true);
    expect(specs.filter((s) => s.bus === "sfx").length).toBe(6);
  });
});

describe("KB-2 projection helpers", () => {
  it("flight scale shrinks from 1.0 to 0.72", () => {
    expect(flightScale(0)).toBe(1);
    expect(flightScale(1)).toBeCloseTo(0.72, 6);
    expect(flightScale(0.5)).toBeCloseTo(0.86, 6);
    expect(flightScale(2)).toBeCloseTo(0.72, 6);
  });

  it("ball display scale applies perspective only in flight", () => {
    expect(ballDisplayScale({ phase: "strike_zone", scale: 1.08, depth: 0 }, 1.08)).toBeCloseTo(1.08, 6);
    expect(ballDisplayScale({ phase: "kicked_in_flight", scale: 1, depth: 1 }, 0.96)).toBeCloseTo(0.96 * 0.72, 6);
  });

  it("shadow shrinks as the idle ball rises", () => {
    expect(shadowScale(965, 965, 210)).toBe(1);
    expect(shadowScale(755, 965, 210)).toBeCloseTo(0.65, 6);
  });

  it("countdown formatting and streak badges", () => {
    expect(formatCountdown(60)).toBe("1:00");
    expect(formatCountdown(41.2)).toBe("0:42");
    expect(formatCountdown(6)).toBe("0:06");
    expect(formatCountdown(-1)).toBe("0:00");
    const th = TUNABLES.scoring.comboThresholds;
    expect(streakBadge(1, th)).toBe("");
    expect(streakBadge(2, th)).toBe("x2");
    expect(streakBadge(5, th)).toBe("x3");
    expect(streakBadge(8, th)).toBe("x4!");
  });
});

describe("KB-2 module registration", () => {
  it("Coconut Kick replaces the kickball placeholder and all 4 games are ready", () => {
    const reg = registerPlaceholderGames(new GameRegistry());
    reg.replace(new JungleDodgeModule());
    reg.replace(new BouncyHurdlesModule());
    reg.replace(new PassTheBananaModule());
    reg.replace(new CoconutKickModule());
    const m = reg.get("kickball");
    expect(m?.status).toBe("ready");
    expect(m?.title).toBe("Coconut Kick");
    expect(reg.list().filter((x) => x.status === "ready").length).toBe(4);
  });
});
