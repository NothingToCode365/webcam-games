import { describe, expect, it } from "vitest";
import { PlaceholderGameModule, registerPlaceholderGames } from "./placeholder-games.ts";
import { GAME_IDS, GameRegistry, type FitnessGameModule, type GameModuleContext } from "./registry.ts";

function fake(id: FitnessGameModule["id"], log: string[] = []): FitnessGameModule {
  return {
    id,
    title: id,
    status: "ready",
    mount(_ctx: GameModuleContext) { log.push("mount " + id); },
    unmount() { log.push("unmount " + id); },
  };
}

describe("GameRegistry", () => {
  it("lists the four game ids in hub order", () => {
    expect(GAME_IDS).toEqual(["obstacle-course", "hurdle-race", "relay", "kickball"]);
  });
  it("registers and looks up modules", () => {
    const reg = new GameRegistry().register(fake("relay"));
    expect(reg.has("relay")).toBe(true);
    expect(reg.get("relay")?.id).toBe("relay");
    expect(reg.get("kickball")).toBeUndefined();
  });
  it("rejects duplicate registration", () => {
    const reg = new GameRegistry().register(fake("relay"));
    expect(() => reg.register(fake("relay"))).toThrow(/already registered/);
  });
  it("replaces a placeholder with a real module", () => {
    const reg = new GameRegistry().register(new PlaceholderGameModule("relay"));
    reg.replace(fake("relay"));
    expect(reg.get("relay")?.status).toBe("ready");
    expect(reg.list()).toHaveLength(1);
  });
  it("lists modules in hub order regardless of registration order", () => {
    const reg = new GameRegistry().register(fake("kickball")).register(fake("obstacle-course")).register(fake("relay"));
    expect(reg.list().map((m) => m.id)).toEqual(["obstacle-course", "relay", "kickball"]);
  });
});

describe("placeholder games", () => {
  it("registers all four games as coming-soon with the ticket titles", () => {
    const reg = registerPlaceholderGames(new GameRegistry());
    expect(reg.list().map((m) => [m.id, m.title, m.status])).toEqual([
      ["obstacle-course", "Obstacle Course", "coming-soon"],
      ["hurdle-race", "Hurdle Race", "coming-soon"],
      ["relay", "Relay", "coming-soon"],
      ["kickball", "Kickball", "coming-soon"],
    ]);
  });
  it("unmount is safe before mount", () => {
    expect(() => new PlaceholderGameModule("relay").unmount()).not.toThrow();
  });
});
