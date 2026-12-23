import { describe, expect, it } from "vitest";
import { InputLockout, ROUND_OVER_CARD_IN_MS, ROUND_OVER_DIM_ALPHA, ROUND_OVER_LOCKOUT_MS } from "./round-over.ts";

describe("round over tunables", () => {
  it("uses the Designer's lockout, card-in and dim values", () => {
    expect(ROUND_OVER_LOCKOUT_MS).toBe(750);
    expect(ROUND_OVER_CARD_IN_MS).toBe(260);
    expect(ROUND_OVER_DIM_ALPHA).toBe(0.52);
  });
});

describe("InputLockout", () => {
  it("is locked for the first 750 ms and unlocks after", () => {
    const l = new InputLockout();
    expect(l.locked).toBe(true);
    l.update(749);
    expect(l.locked).toBe(true);
    l.update(1);
    expect(l.locked).toBe(false);
  });
  it("resets when the card is shown again", () => {
    const l = new InputLockout();
    l.update(1000);
    expect(l.locked).toBe(false);
    l.reset();
    expect(l.locked).toBe(true);
  });
  it("ignores negative dt", () => {
    const l = new InputLockout();
    l.update(-500);
    expect(l.locked).toBe(true);
  });
});
