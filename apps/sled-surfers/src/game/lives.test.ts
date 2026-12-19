import { describe, expect, it } from "vitest";
import { Lives } from "./lives.ts";
import { Boosts } from "./boosts.ts";
import { Slipstream } from "./slipstream.ts";
import { Flow } from "./flow.ts";
import { TUNABLES } from "./tunables.ts";

const none = { armsOut: false, handsUp: false, tracked: true };
const out = { armsOut: true, handsUp: false, tracked: true };
function hold(f: Flow, g: typeof none, ms: number): void {
  for (let t = 0; t < ms; t += 1000 / 60) f.update(g, 1000 / 60, false);
}

describe("tunables", () => {
  it("mirror the Designer's gameplay-tunables.json", () => {
    expect(TUNABLES.lives.max).toBe(3);
    expect(TUNABLES.lives.invuln_ms).toBe(1800);
    expect(TUNABLES.speed_model.boost_cap).toBe(1.6);
  });
});

describe("Lives", () => {
  it("starts with 3 and only a snowplough costs one", () => {
    const l = new Lives();
    expect(l.count).toBe(3);
    expect(l.hit("pine").lostLife).toBe(false);
    expect(l.hit("lamp_post").lostLife).toBe(false);
    expect(l.hit("ice_wall").lostLife).toBe(false);
    expect(l.count).toBe(3);
    const r = l.hit("snowplow");
    expect(r.lostLife).toBe(true);
    expect(l.count).toBe(2);
    expect(l.invulnerable).toBe(true);
  });
  it("ignores crashes during 1.8 s of invulnerability", () => {
    const l = new Lives();
    l.hit("snowplow");
    l.update(1000);
    expect(l.hit("snowplow").lostLife).toBe(false);
    expect(l.count).toBe(2);
    l.update(900);
    expect(l.invulnerable).toBe(false);
    l.hit("snowplow");
    expect(l.count).toBe(1);
    expect(l.lastLife).toBe(true);
  });
  it("hearts refill one up to 3", () => {
    const l = new Lives();
    expect(l.heart()).toBe(false);
    l.hit("snowplow");
    expect(l.heart()).toBe(true);
    expect(l.count).toBe(3);
  });
  it("game over at 0", () => {
    const l = new Lives();
    for (let i = 0; i < 3; i++) {
      l.hit("snowplow");
      l.update(2000);
    }
    expect(l.count).toBe(0);
    expect(l.gameOver).toBe(true);
  });
});

describe("Boosts", () => {
  it("ramp landing gives x1.3, clean landing x1.4, and they do not stack with themselves", () => {
    const b = new Boosts();
    b.landing(false);
    expect(b.multiplier).toBeCloseTo(1.3, 5);
    b.landing(false);
    expect(b.multiplier).toBeCloseTo(1.3, 5);
    const c = new Boosts();
    c.landing(true);
    expect(c.multiplier).toBeCloseTo(1.4, 5);
  });
  it("holds then decays linearly back to 1", () => {
    const b = new Boosts();
    b.landing(false);
    b.update(1200);
    expect(b.multiplier).toBeCloseTo(1.3, 5);
    b.update(400);
    expect(b.multiplier).toBeCloseTo(1.15, 5);
    b.update(400);
    expect(b.multiplier).toBeCloseTo(1, 5);
  });
  it("pads add 25% each, stack to +50%, and refresh", () => {
    const b = new Boosts();
    b.pad();
    expect(b.multiplier).toBeCloseTo(1.25, 5);
    b.pad();
    expect(b.multiplier).toBeCloseTo(1.5, 5);
    b.pad();
    expect(b.multiplier).toBeCloseTo(1.5, 5);
  });
  it("different sources multiply but the total is capped at x1.6", () => {
    const b = new Boosts();
    b.landing(true);
    b.pad();
    b.pad();
    expect(b.multiplier).toBeCloseTo(1.6, 5);
    expect(Boosts.cap).toBe(1.6);
  });
  it("bonks cancel boosts", () => {
    const b = new Boosts();
    b.pad();
    b.cancel();
    expect(b.multiplier).toBe(1);
  });
});

describe("Slipstream", () => {
  it("is driven by acceleration, not steady speed", () => {
    const s = new Slipstream();
    let mph = 50;
    for (let i = 0; i < 120; i++) s.update(mph, 1000 / 60, 0.3);
    expect(s.slip).toBeLessThan(0.05);
    for (let i = 0; i < 30; i++) { mph += 20 / 60; s.update(mph, 1000 / 60, 0.3); }
    expect(s.slip).toBeGreaterThan(0.8);
  });
  it("flares on events and decays to the residual when steady", () => {
    const s = new Slipstream();
    s.flare(0.85);
    s.update(50, 16, 0.3);
    expect(s.slip).toBeGreaterThanOrEqual(0.85);
    for (let i = 0; i < 60; i++) s.update(50, 16, 0.3);
    expect(s.slip).toBeLessThan(0.05);
    for (let i = 0; i < 120; i++) s.update(50, 16, 1);
    expect(s.slip).toBeCloseTo(0.18, 1);
  });
});

describe("game over flow", () => {
  it("ends the run at game over, ignores input for 800 ms, then arms out 1 s restarts", () => {
    const f = new Flow();
    f.command("toggle");
    expect(f.phase).toBe("playing");
    f.gameOver();
    expect(f.phase).toBe("gameover");
    hold(f, out, 700);
    expect(f.phase).toBe("gameover");
    hold(f, none, 200);
    hold(f, out, 1100);
    expect(f.phase).toBe("playing");
    expect(f.restartedByPlayAgain).toBe(true);
  });
  it("keyboard or OK restarts after the lockout", () => {
    const f = new Flow();
    f.command("toggle");
    f.gameOver();
    f.command("toggle");
    expect(f.phase).toBe("gameover");
    hold(f, none, 900);
    f.command("toggle");
    expect(f.phase).toBe("playing");
  });
});
