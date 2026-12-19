import { describe, expect, it } from "vitest";
import { fit16x9 } from "./layout.ts";

describe("16:9 stage", () => {
  it("fills a 16:9 window", () => {
    expect(fit16x9(1920, 1080)).toEqual({ width: 1920, height: 1080 });
  });

  it("pillarboxes a wider window", () => {
    expect(fit16x9(2560, 1080)).toEqual({ width: 1920, height: 1080 });
  });

  it("letterboxes a taller window", () => {
    expect(fit16x9(1920, 1200)).toEqual({ width: 1920, height: 1080 });
  });
});
