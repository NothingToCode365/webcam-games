import { describe, expect, it } from "vitest";
import { bodyPose } from "../tracking/dodge-test-helpers.ts";
import type { BodySpec } from "../tracking/fixtures.ts";
import { TwoPlayerSlotTracker } from "./two-player-tracker.ts";
import { PosePipeline } from "../tracking/pipeline.ts";
import { FakePoseDetector } from "../tracking/pose-landmarker.ts";
import { makeRawPose } from "../tracking/fixtures.ts";
import { poseMetrics, type StagePose } from "../tracking/types.ts";

const DT = 1000 / 30;
const person = (cx: number, over: Partial<BodySpec> = {}): StagePose =>
  bodyPose({ cx, noseY: 330, shoulderY: 410, hipY: 610, kneeY: 790, ankleY: 960, halfWidth: 95, ...over });
const toddler = (cx: number): StagePose => bodyPose({ cx, noseY: 560, shoulderY: 610, hipY: 720, kneeY: 820, ankleY: 905, halfWidth: 60 });
const cx = (p: StagePose | null): number | null => (p ? Math.round(poseMetrics(p)!.centerX) : null);

function feed(tr: TwoPlayerSlotTracker, frames: StagePose[][], t0 = 0) {
  let t = t0;
  let last = tr.update(frames[0]!, t);
  for (const f of frames.slice(1)) {
    t += DT;
    last = tr.update(f, t);
  }
  return { last, t };
}

describe("TwoPlayerSlotTracker", () => {
  it("locks two standing players to P1 (left) and P2 (right)", () => {
    const tr = new TwoPlayerSlotTracker();
    const frames = Array.from({ length: 30 }, () => [person(1300), person(620)]);
    const { last } = feed(tr, frames);
    expect(cx(last.p1)).toBeGreaterThan(560);
    expect(cx(last.p1)).toBeLessThan(680);
    expect(cx(last.p2)).toBeGreaterThan(1240);
    expect(last.slots.p1.present).toBe(true);
    expect(last.slots.p2.present).toBe(true);
  });

  it("does not swap IDs when players jitter across the centre line", () => {
    const tr = new TwoPlayerSlotTracker();
    let t = 0;
    for (let i = 0; i < 20; i++, t += DT) tr.update([person(800), person(1120)], t);
    for (let i = 0; i < 90; i++, t += DT) {
      // both drift toward the middle and jitter across x=960 within the deadzone
      const a = 880 + 70 * Math.sin(i / 3);
      const b = 1040 - 70 * Math.sin(i / 3 + 1);
      const r = tr.update([person(a), person(b)], t);
      expect(cx(r.p1)!).toBeLessThan(1000);
      expect(cx(r.p2)!).toBeGreaterThan(920);
      expect(cx(r.p1)!).toBeLessThan(cx(r.p2)!);
    }
  });

  it("rejects a seated couch bystander behind two active players", () => {
    const tr = new TwoPlayerSlotTracker();
    const couch = bodyPose({ cx: 960, noseY: 330, shoulderY: 380, hipY: 480, kneeY: 500, ankleY: 640, halfWidth: 55, seated: true });
    const { last } = feed(tr, Array.from({ length: 20 }, () => [couch, person(640), toddler(1280)]));
    expect(last.candidates.length).toBe(2);
    expect(cx(last.p1)).toBeGreaterThan(580);
    expect(cx(last.p1)).toBeLessThan(700);
    expect(cx(last.p2)).toBeGreaterThan(1210);
  });

  it("handles single-player-present cases by side", () => {
    const left = new TwoPlayerSlotTracker();
    const l = feed(left, Array.from({ length: 10 }, () => [person(640)])).last;
    expect(l.p1).not.toBeNull();
    expect(l.p2).toBeNull();
    const right = new TwoPlayerSlotTracker();
    const r = feed(right, Array.from({ length: 10 }, () => [person(1280)])).last;
    expect(r.p2).not.toBeNull();
    expect(r.p1).toBeNull();
  });

  it("holds a slot through a brief dropout independently, then releases it", () => {
    const tr = new TwoPlayerSlotTracker();
    let t = 0;
    for (let i = 0; i < 20; i++, t += DT) tr.update([person(640), person(1280)], t);
    // P2 disappears for 400 ms
    let r = tr.update([person(640)], t);
    for (let e = 0; e < 400; e += DT) {
      t += DT;
      r = tr.update([person(640)], t);
    }
    expect(r.p1).not.toBeNull();
    expect(r.p2).not.toBeNull();
    expect(r.slots.p2.held).toBe(true);
    expect(r.slots.p1.held).toBe(false);
    // stays away past 600 ms grace
    for (let e = 0; e < 500; e += DT) {
      t += DT;
      r = tr.update([person(640)], t);
    }
    expect(r.p2).toBeNull();
    expect(r.p1).not.toBeNull();
    // P2 returns on the right
    t += DT;
    r = tr.update([person(640), person(1280)], t);
    expect(r.p2).not.toBeNull();
    expect(r.slots.p2.present).toBe(true);
  });

  it("keeps smoothing state separate per slot", () => {
    const tr = new TwoPlayerSlotTracker();
    let t = 0;
    for (let i = 0; i < 30; i++, t += DT) tr.update([person(600), person(1300)], t);
    t += DT;
    const r = tr.update([person(640), person(1300)], t);
    // P1 moves a little toward 640 but is smoothed, P2 unchanged
    expect(cx(r.p1)!).toBeGreaterThan(600);
    expect(cx(r.p1)!).toBeLessThan(640);
    expect(cx(r.p2)).toBe(1300);
  });
});

describe("1P backward compatibility", () => {
  it("pipeline active pose is unchanged by the two-player tracker and twoPlayer is exposed", () => {
    const frames = [[makeRawPose({ cx: 960, noseY: 330, shoulderY: 410, hipY: 610, kneeY: 790, ankleY: 960, halfWidth: 95 })]];
    const pipe = new PosePipeline(new FakePoseDetector(frames));
    const f = pipe.process(0, 1280, 720);
    expect(f.active).not.toBeNull();
    expect(f.twoPlayer).toBeDefined();
    expect(f.foreground.index).toBe(0);
  });
});
