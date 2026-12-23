import { describe, expect, it } from "vitest";
import { devOptions } from "./dev.ts";
import { fixturePoseAt } from "./game/fixture.ts";
import { armTilt } from "./game/steering.ts";
import { readGestures } from "./game/gestures.ts";

describe("devOptions", () => {
  it("reads keyboard and fixture flags only in dev", () => {
    expect(devOptions("?input=keyboard", true)).toEqual({ keyboard: true, fixture: false, debug: false, autostart: false, scene: null });
    expect(devOptions("?pose=fixture&autostart=1", true).fixture).toBe(true);
    expect(devOptions("?pose=fixture&autostart=1", true).autostart).toBe(true);
    expect(devOptions("?input=keyboard", false).keyboard).toBe(false);
  });
});

describe("fixturePoseAt", () => {
  it("cycles through arms out, tilts and hands up", () => {
    expect(readGestures(fixturePoseAt(500)).armsOut).toBe(true);
    expect(armTilt(fixturePoseAt(4000))?.deg ?? 0).toBeGreaterThan(10);
    expect(armTilt(fixturePoseAt(7500))?.deg ?? 0).toBeLessThan(-10);
  });
});
