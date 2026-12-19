import { describe, expect, it } from "vitest";
import { isDebugEnabled } from "./debug.ts";

describe("debug flag", () => {
  it("is on only for ?debug=1", () => {
    expect(isDebugEnabled("?debug=1")).toBe(true);
    expect(isDebugEnabled("?foo=1&debug=1")).toBe(true);
    expect(isDebugEnabled("")).toBe(false);
    expect(isDebugEnabled("?debug=0")).toBe(false);
    expect(isDebugEnabled("?debug=true")).toBe(false);
  });
});
