import { describe, expect, it } from "vitest";
import { devOptions, skipsCamera } from "./dev.ts";

describe("devOptions", () => {
  it("defaults to camera input, no fixture, no scene, no debug", () => {
    expect(devOptions("")).toEqual({ input: "camera", fixture: false, scene: null, debug: false });
  });

  it("reads ?input=camera|mouse|keyboard", () => {
    expect(devOptions("?input=mouse").input).toBe("mouse");
    expect(devOptions("?input=keyboard").input).toBe("keyboard");
    expect(devOptions("input=camera").input).toBe("camera");
  });

  it("falls back to camera for an unknown input", () => {
    expect(devOptions("?input=gamepad").input).toBe("camera");
  });

  it("reads ?pose=fixture", () => {
    expect(devOptions("?pose=fixture").fixture).toBe(true);
    expect(devOptions("?pose=live").fixture).toBe(false);
  });

  it("reads the four scenes and ignores unknown ones", () => {
    for (const s of ["title", "toddler", "arcade", "roundover"] as const) {
      expect(devOptions(`?scene=${s}`).scene).toBe(s);
    }
    expect(devOptions("?scene=credits").scene).toBeNull();
  });

  it("reads ?debug=1 only", () => {
    expect(devOptions("?debug=1").debug).toBe(true);
    expect(devOptions("?debug=true").debug).toBe(false);
  });

  it("combines flags", () => {
    expect(devOptions("?input=mouse&pose=fixture&scene=arcade&debug=1")).toEqual({
      input: "mouse", fixture: true, scene: "arcade", debug: true,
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
