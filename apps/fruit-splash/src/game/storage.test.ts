import { describe, expect, it } from "vitest";
import { BestScoreStore, STORAGE_KEY, type StorageLike } from "./storage.ts";

class Mem implements StorageLike {
  m = new Map<string, string>();
  getItem(k: string) { return this.m.get(k) ?? null; }
  setItem(k: string, v: string) { this.m.set(k, v); }
}

describe("BestScoreStore", () => {
  it("uses the versioned key fruit_splash_v1", () => {
    expect(STORAGE_KEY).toBe("fruit_splash_v1");
  });

  it("starts at 0 and writes a new best", () => {
    const m = new Mem();
    const s = new BestScoreStore(m);
    expect(s.getBest()).toBe(0);
    expect(s.submit(120)).toBe(true);
    expect(s.getBest()).toBe(120);
    expect(JSON.parse(m.getItem(STORAGE_KEY)!)).toEqual({ version: 1, arcadeBest: 120 });
  });

  it("does not replace the best with an equal or lower score", () => {
    const s = new BestScoreStore(new Mem());
    s.submit(200);
    expect(s.submit(200)).toBe(false);
    expect(s.submit(50)).toBe(false);
    expect(s.submit(-5)).toBe(false);
    expect(s.getBest()).toBe(200);
  });

  it("persists across store instances", () => {
    const m = new Mem();
    new BestScoreStore(m).submit(245);
    expect(new BestScoreStore(m).getBest()).toBe(245);
  });

  it("treats corrupt or wrong-version data as no best", () => {
    const m = new Mem();
    m.setItem(STORAGE_KEY, "{not json");
    expect(new BestScoreStore(m).getBest()).toBe(0);
    m.setItem(STORAGE_KEY, JSON.stringify({ version: 99, arcadeBest: 500 }));
    expect(new BestScoreStore(m).getBest()).toBe(0);
    m.setItem(STORAGE_KEY, JSON.stringify({ version: 1, arcadeBest: "abc" }));
    expect(new BestScoreStore(m).getBest()).toBe(0);
    m.setItem(STORAGE_KEY, JSON.stringify({ version: 1, arcadeBest: -3 }));
    expect(new BestScoreStore(m).getBest()).toBe(0);
  });

  it("works when storage is unavailable", () => {
    const s = new BestScoreStore(null);
    expect(s.getBest()).toBe(0);
    expect(s.submit(80)).toBe(true);
    expect(s.getBest()).toBe(80);
  });

  it("survives storage that throws", () => {
    const bad: StorageLike = {
      getItem() { throw new Error("blocked"); },
      setItem() { throw new Error("quota"); },
    };
    const s = new BestScoreStore(bad);
    expect(s.getBest()).toBe(0);
    expect(s.submit(60)).toBe(true);
    expect(s.getBest()).toBe(60);
  });
});
