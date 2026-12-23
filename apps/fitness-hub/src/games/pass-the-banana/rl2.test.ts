import { describe, expect, it } from "vitest";
import { passTheBananaSoundSpecs, soundsForEvent } from "./audio.ts";
import { cameraSlotFor, sideXFor, slotLabel } from "./slots.ts";
import { initialPlayerCount, PassTheBananaModule } from "./module.ts";
import { GameRegistry } from "../../hub/registry.ts";
import { JungleDodgeModule } from "../jungle-dodge/module.ts";
import { BouncyHurdlesModule } from "../bouncy-hurdles/module.ts";
import { registerPlaceholderGames } from "../../hub/placeholder-games.ts";
import type { PassTheBananaSummary } from "./sim.ts";

const summary = {} as PassTheBananaSummary;

describe("RL-2 audio mapping", () => {
  it("maps relay events to kit sounds", () => {
    expect(soundsForEvent({ type: "leg_started", leg: 1, runner: "p1" })).toEqual([]);
    expect(soundsForEvent({ type: "leg_started", leg: 2, runner: "p2" })).toEqual(["pass-the-banana/sfx_step_boost"]);
    expect(soundsForEvent({ type: "handoff_ready", handoff: 1, from: "p1", to: "p2" })).toEqual(["pass-the-banana/sfx_leg_complete"]);
    expect(soundsForEvent({ type: "handoff_completed", handoff: 1, from: "p1", to: "p2", tier: "perfect", trigger: "keyboard", durationS: 0.4 })).toEqual(["pass-the-banana/sfx_baton_pass", "pass-the-banana/sfx_step_boost"]);
    expect(soundsForEvent({ type: "handoff_completed", handoff: 1, from: "p1", to: "p2", tier: "assisted", trigger: "auto_assist", durationS: 6.5 })).toEqual(["pass-the-banana/sfx_baton_pass"]);
    expect(soundsForEvent({ type: "final_stretch", leg: 2, runner: "p2" })).toEqual(["pass-the-banana/sfx_step_boost"]);
    expect(soundsForEvent({ type: "relay_finished", summary })).toEqual(["pass-the-banana/sfx_team_finish"]);
  });

  it("loads the kit manifest with folder-prefixed ids and looping music", () => {
    const specs = passTheBananaSoundSpecs();
    expect(specs.length).toBe(7);
    const bgm = specs.find((s) => s.id === "pass-the-banana/bgm_pass_banana_loop");
    expect(bgm?.bus).toBe("music");
    expect(bgm?.loop).toBe(true);
  });
});

describe("RL-2 leg/slot mapping", () => {
  it("2P: P1 left camera slot, P2 right", () => {
    expect(cameraSlotFor("p1", 2)).toBe("p1");
    expect(cameraSlotFor("p2", 2)).toBe("p2");
  });

  it("3P/4P alternate camera sides so the incoming runner uses the other slot", () => {
    expect(["p1", "p2", "p3", "p4"].map((s) => cameraSlotFor(s as "p1", 4))).toEqual(["p1", "p2", "p1", "p2"]);
    expect(cameraSlotFor("p3", 3)).not.toBe(cameraSlotFor("p2", 3));
    expect(sideXFor("p1", 4)).toBeLessThan(sideXFor("p2", 4));
  });

  it("solo player is centred", () => {
    expect(sideXFor("p1", 1)).toBe(960);
    expect(slotLabel("p3")).toBe("P3");
  });

  it("player count: ?players=N overrides stored value, default 2", () => {
    expect(initialPlayerCount("?game=relay&players=3", "1")).toBe(3);
    expect(initialPlayerCount("?game=relay", "4")).toBe(4);
    expect(initialPlayerCount("", null)).toBe(2);
    expect(initialPlayerCount("?players=9", null)).toBe(2);
  });
});

describe("RL-2 module registration", () => {
  it("replaces the relay placeholder with a ready Pass the Banana module", () => {
    const reg = registerPlaceholderGames(new GameRegistry());
    expect(reg.get("relay")?.status).toBe("coming-soon");
    reg.replace(new PassTheBananaModule());
    expect(reg.get("relay")?.status).toBe("ready");
    expect(reg.get("relay")?.title).toBe("Pass the Banana");
    reg.replace(new JungleDodgeModule());
    reg.replace(new BouncyHurdlesModule());
    expect(reg.list().filter((m) => m.status === "ready").map((m) => m.id).sort()).toEqual(["hurdle-race", "obstacle-course", "relay"]);
    expect(reg.get("kickball")?.status).toBe("coming-soon");
  });
});
