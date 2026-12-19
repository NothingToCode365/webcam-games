import { describe, expect, it } from "vitest";
import { Flow } from "./flow.ts";

const none = { armsOut: false, handsUp: false, tracked: true };
const out = { armsOut: true, handsUp: false, tracked: true };
const up = { armsOut: false, handsUp: true, tracked: true };

function hold(f: Flow, g: typeof none, ms: number, lost = false): void {
  for (let t = 0; t < ms; t += 1000 / 60) f.update(g, 1000 / 60, lost);
}

describe("Flow", () => {
  it("starts after arms out for 1 s; releasing early drains the hold", () => {
    const f = new Flow();
    expect(f.phase).toBe("title");
    hold(f, out, 600);
    expect(f.phase).toBe("title");
    const held = f.startProgress;
    expect(held).toBeGreaterThan(0.5);
    hold(f, none, 100);
    expect(f.startProgress).toBeLessThan(held);
    expect(f.startProgress).toBeGreaterThan(0);
    hold(f, out, 1100);
    expect(f.phase).toBe("playing");
  });
  it("pauses after hands above head for 1.2 s, and resumes on arms out for 1 s", () => {
    const f = new Flow();
    hold(f, out, 1100);
    hold(f, up, 1000);
    expect(f.phase).toBe("playing");
    hold(f, up, 300);
    expect(f.phase).toBe("paused");
    hold(f, up, 2000);
    expect(f.phase).toBe("paused");
    hold(f, none, 200);
    hold(f, out, 1100);
    expect(f.phase).toBe("playing");
  });
  it("shows the arms-lost prompt while playing and arms are lost", () => {
    const f = new Flow();
    hold(f, out, 1100);
    f.update(none, 16, true);
    expect(f.armsLostPrompt).toBe(true);
  });
  it("a crash ends the run and returns to the title", () => {
    const f = new Flow();
    hold(f, out, 1100);
    f.crash();
    expect(f.phase).toBe("crashed");
    hold(f, none, 1900);
    expect(f.phase).toBe("title");
  });
  it("keyboard commands start, pause and resume without gestures", () => {
    const f = new Flow();
    f.command("toggle");
    expect(f.phase).toBe("playing");
    f.command("toggle");
    expect(f.phase).toBe("paused");
    f.command("toggle");
    expect(f.phase).toBe("playing");
  });
});
