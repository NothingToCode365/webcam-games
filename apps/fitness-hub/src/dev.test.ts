import { describe, expect, it } from "vitest";
import { devOptions, initialRouteOverride, skipsCamera } from "./dev.ts";

describe("devOptions", () => {
  it("defaults to camera input, no fixture, no game, no scene, no debug", () => {
    expect(devOptions("")).toEqual({ input: "camera", fixture: false, fixture2p: false, game: null, scene: null, debug: false });
  });
  it("reads ?input=camera|keyboard|mouse", () => {
    expect(devOptions("?input=keyboard").input).toBe("keyboard");
    expect(devOptions("?input=mouse").input).toBe("mouse");
    expect(devOptions("input=camera").input).toBe("camera");
    expect(devOptions("?input=gamepad").input).toBe("camera");
  });
  it("reads ?pose=fixture", () => {
    expect(devOptions("?pose=fixture").fixture).toBe(true);
    expect(devOptions("?pose=live").fixture).toBe(false);
  });
  it("reads the four games and ignores unknown ones", () => {
    for (const g of ["obstacle-course", "hurdle-race", "relay", "kickball"] as const) {
      expect(devOptions("?game=" + g).game).toBe(g);
    }
    expect(devOptions("?game=bowling").game).toBeNull();
  });
  it("reads the four scenes and ignores unknown ones", () => {
    for (const s of ["hub", "calibrate", "play", "results"] as const) {
      expect(devOptions("?scene=" + s).scene).toBe(s);
    }
    expect(devOptions("?scene=title").scene).toBeNull();
  });
  it("reads ?debug=1 only", () => {
    expect(devOptions("?debug=1").debug).toBe(true);
    expect(devOptions("?debug=true").debug).toBe(false);
  });
  it("combines flags", () => {
    expect(devOptions("?input=keyboard&pose=fixture&game=relay&scene=play&debug=1")).toEqual({
      input: "keyboard", fixture: true, fixture2p: false, game: "relay", scene: "play", debug: true,
    });
  });
});

describe("skipsCamera", () => {
  it("asks for the camera only for camera input without fixture", () => {
    expect(skipsCamera(devOptions(""))).toBe(false);
    expect(skipsCamera(devOptions("?input=mouse"))).toBe(true);
    expect(skipsCamera(devOptions("?input=keyboard"))).toBe(true);
    expect(skipsCamera(devOptions("?pose=fixture"))).toBe(true);
  });
});

describe("initialRouteOverride", () => {
  it("is null without game or scene", () => {
    expect(initialRouteOverride(devOptions(""))).toBeNull();
    expect(initialRouteOverride(devOptions("?scene=play"))).toBeNull();
  });
  it("opens the requested game", () => {
    expect(initialRouteOverride(devOptions("?game=relay&scene=results"))).toEqual({ kind: "game", game: "relay" });
  });
  it("scene=hub wins over game", () => {
    expect(initialRouteOverride(devOptions("?game=relay&scene=hub"))).toEqual({ kind: "hub" });
  });
});
