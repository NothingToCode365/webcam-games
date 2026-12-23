import { describe, expect, it } from "vitest";
import { TickTracker, secondsLeft, timerColor, TIMER_COLORS, WARNING_TICK_LAST_S } from "./arcade-hud.ts";

describe("arcade timer", () => {
  it("uses the Designer's colours", () => {
    expect(TIMER_COLORS).toEqual({ normal: 0x43c653, warning: 0xffb72b, urgent: 0xff4a5a });
  });
  it("is green above 15 s, amber at 15 s, red at 5 s", () => {
    expect(timerColor(60)).toBe(TIMER_COLORS.normal);
    expect(timerColor(16)).toBe(TIMER_COLORS.normal);
    expect(timerColor(15)).toBe(TIMER_COLORS.warning);
    expect(timerColor(6)).toBe(TIMER_COLORS.warning);
    expect(timerColor(5)).toBe(TIMER_COLORS.urgent);
    expect(timerColor(0)).toBe(TIMER_COLORS.urgent);
  });
  it("rounds remaining time up to whole seconds", () => {
    expect(secondsLeft(60000)).toBe(60);
    expect(secondsLeft(41500)).toBe(42);
    expect(secondsLeft(1)).toBe(1);
    expect(secondsLeft(0)).toBe(0);
  });
});

describe("warning ticks", () => {
  it("ticks once per second during the last 10 s only", () => {
    expect(WARNING_TICK_LAST_S).toBe(10);
    const t = new TickTracker();
    const fired: number[] = [];
    for (let s = 60; s >= 0; s--) {
      if (t.update(s)) fired.push(s);
      t.update(s); // repeated frames in the same second do not tick again
    }
    expect(fired).toEqual([10, 9, 8, 7, 6, 5, 4, 3, 2, 1]);
  });
  it("does not tick on the first reading", () => {
    const t = new TickTracker();
    expect(t.update(5)).toBe(false);
  });
});
