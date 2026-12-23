import { describe, expect, it } from "vitest";
import { RoundFlow } from "./round-flow.ts";

describe("RoundFlow.replay()", () => {
  it("does nothing outside round-over", () => {
    const f = new RoundFlow({ scene: "play" });
    f.update(0);
    expect(f.replay(100)).toEqual([]);
    expect(f.current).toBe("play");
  });

  it("respects the 750 ms lockout, then goes back to countdown and emits replay", () => {
    const f = new RoundFlow({ scene: "play" });
    f.update(0);
    f.endRound(1000);
    expect(f.current).toBe("round-over");
    expect(f.replay(1500)).toEqual([]);
    expect(f.current).toBe("round-over");
    const ev = f.replay(1800);
    expect(ev.map((e) => e.type)).toContain("replay");
    expect(f.current).toBe("countdown");
  });

  it("works from the dev results scene", () => {
    const f = new RoundFlow({ scene: "results" });
    f.update(0);
    expect(f.replay(100)).toEqual([]);
    expect(f.replay(1000).length).toBeGreaterThan(0);
    expect(f.current).toBe("countdown");
  });
});
