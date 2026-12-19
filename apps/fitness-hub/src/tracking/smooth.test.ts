import { describe, expect, it } from "vitest";
import { KeyedPoseSmoother, PoseSmoother } from "./smooth.ts";
import type { StageLandmark } from "./types.ts";

const pose = (x: number, visibility = 1): StageLandmark[] =>
  Array.from({ length: 33 }, () => ({ x, y: x / 2, z: 0, visibility }));

describe("PoseSmoother", () => {
  it("returns the first pose unchanged", () => {
    const s = new PoseSmoother();
    expect(s.filter(pose(100), 0)[0]!.x).toBe(100);
  });

  it("eases toward a new position with a time-based alpha", () => {
    const s = new PoseSmoother({ tauMs: 40 });
    s.filter(pose(100), 0);
    const out = s.filter(pose(200), 40)[0]!.x;
    const a = 1 - Math.exp(-1);
    expect(out).toBeCloseTo(100 + a * 100, 6);
  });

  it("is frame-rate independent: two 20 ms steps match one 40 ms step", () => {
    const a = new PoseSmoother({ tauMs: 40 });
    a.filter(pose(0), 0);
    a.filter(pose(100), 20);
    const two = a.filter(pose(100), 40)[0]!.x;
    const b = new PoseSmoother({ tauMs: 40 });
    b.filter(pose(0), 0);
    const one = b.filter(pose(100), 40)[0]!.x;
    expect(two).toBeCloseTo(one, 6);
  });

  it("does not pull a valid position toward an invisible landmark", () => {
    const s = new PoseSmoother({ tauMs: 40 });
    s.filter(pose(100), 0);
    const held = s.filter(pose(900, 0.1), 33)[5]!;
    expect(held.x).toBe(100);
    expect(held.visibility).toBe(0.1);
    const next = s.filter(pose(110), 66)[5]!;
    expect(next.x).toBeGreaterThan(100);
    expect(next.x).toBeLessThan(110);
  });

  it("gates each landmark separately", () => {
    const s = new PoseSmoother({ tauMs: 40 });
    s.filter(pose(100), 0);
    const mixed = pose(200);
    mixed[10] = { x: 800, y: 0, z: 0, visibility: 0.2 };
    const out = s.filter(mixed, 40);
    expect(out[10]!.x).toBe(100);
    expect(out[11]!.x).toBeGreaterThan(100);
  });

  it("snaps when a landmark reappears after being invisible longer than the stale timeout", () => {
    const s = new PoseSmoother({ tauMs: 40, staleResetMs: 500 });
    s.filter(pose(100), 0);
    s.filter(pose(100, 0.1), 100);
    const out = s.filter(pose(700), 900)[0]!;
    expect(out.x).toBe(700);
  });

  it("passes an invisible landmark through when it was never seen", () => {
    const s = new PoseSmoother();
    expect(s.filter(pose(300, 0.1), 0)[0]).toEqual({ x: 300, y: 150, z: 0, visibility: 0.1 });
  });

  it("resets", () => {
    const s = new PoseSmoother();
    s.filter(pose(100), 0);
    s.reset();
    expect(s.filter(pose(500), 10)[0]!.x).toBe(500);
  });
});

describe("KeyedPoseSmoother", () => {
  it("restarts smoothing when the key changes", () => {
    const k = new KeyedPoseSmoother({ tauMs: 40 });
    k.use("a");
    k.filter(pose(100), 0);
    k.use("a");
    expect(k.filter(pose(200), 40)[0]!.x).toBeLessThan(200);
    k.use("b");
    expect(k.filter(pose(900), 80)[0]!.x).toBe(900);
  });
});
