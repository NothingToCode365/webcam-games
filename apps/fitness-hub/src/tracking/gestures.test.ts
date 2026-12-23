import { describe, expect, it } from "vitest";
import { coverMapping } from "../stage/layout.ts";
import { ADULT_STANDING, TODDLER_STANDING, makeRawPose, type BodySpec } from "./fixtures.ts";
import { GestureDetector, detectGesturePose, keyAction } from "./gestures.ts";
import { rawPoseToStage } from "./transform.ts";
import { PoseIndex, type StageLandmark, type StagePose } from "./types.ts";

const m = coverMapping(1280, 720, true);
const base = (b: BodySpec): StageLandmark[] => rawPoseToStage(m, makeRawPose(b))!.map((l) => ({ ...l }));

function armsOut(b: BodySpec = ADULT_STANDING): StagePose {
  const p = base(b);
  const reach = b.halfWidth * 2.6;
  p[PoseIndex.leftWrist] = { x: b.cx + reach, y: b.shoulderY + 5, z: 0, visibility: 1 };
  p[PoseIndex.rightWrist] = { x: b.cx - reach, y: b.shoulderY + 5, z: 0, visibility: 1 };
  return p;
}

function handsUp(b: BodySpec = ADULT_STANDING): StagePose {
  const p = base(b);
  p[PoseIndex.leftWrist] = { x: b.cx + b.halfWidth, y: b.noseY - 120, z: 0, visibility: 1 };
  p[PoseIndex.rightWrist] = { x: b.cx - b.halfWidth, y: b.noseY - 120, z: 0, visibility: 1 };
  return p;
}

/** Feed the same pose every 33 ms; return frames on which each gesture fired. */
function run(d: GestureDetector, pose: StagePose | null, t0: number, t1: number) {
  const fired = { armsOut: [] as number[], handsUp: [] as number[] };
  for (let t = t0; t <= t1; t += 33) {
    const e = d.update(pose, t);
    if (e.armsOut) fired.armsOut.push(t);
    if (e.handsUp) fired.handsUp.push(t);
  }
  return fired;
}

describe("detectGesturePose", () => {
  it("detects arms out at shoulder height for adults and toddlers", () => {
    expect(detectGesturePose(armsOut()).armsOutPose).toBe(true);
    expect(detectGesturePose(armsOut(TODDLER_STANDING)).armsOutPose).toBe(true);
  });
  it("does not treat standing arms-down as arms out", () => {
    expect(detectGesturePose(base(ADULT_STANDING)).armsOutPose).toBe(false);
  });
  it("detects hands up above the nose", () => {
    const f = detectGesturePose(handsUp());
    expect(f.handsUpPose).toBe(true);
    expect(f.armsOutPose).toBe(false);
  });
  it("requires both wrists", () => {
    const p = armsOut().map((l) => ({ ...l }));
    p[PoseIndex.leftWrist]!.visibility = 0.1;
    expect(detectGesturePose(p).armsOutPose).toBe(false);
    expect(detectGesturePose(null).armsOutPose).toBe(false);
  });
  it("rejects arms raised in a Y (above the shoulders and head)", () => {
    const p = base(ADULT_STANDING);
    p[PoseIndex.leftWrist] = { x: 1200, y: ADULT_STANDING.noseY - 60, z: 0, visibility: 1 };
    p[PoseIndex.rightWrist] = { x: 720, y: ADULT_STANDING.noseY - 60, z: 0, visibility: 1 };
    expect(detectGesturePose(p).armsOutPose).toBe(false);
  });
});

describe("GestureDetector hold debouncing", () => {
  it("a single-frame armsOut spike does not trigger", () => {
    const d = new GestureDetector();
    run(d, base(ADULT_STANDING), 0, 300);
    expect(d.update(armsOut(), 333).armsOut).toBe(false);
    expect(run(d, base(ADULT_STANDING), 366, 1500).armsOut).toEqual([]);
  });

  it("a sustained armsOut hold fires once after 600 ms", () => {
    const d = new GestureDetector();
    const f = run(d, armsOut(), 0, 2000);
    expect(f.armsOut).toHaveLength(1);
    expect(f.armsOut[0]).toBeGreaterThanOrEqual(600);
    expect(f.armsOut[0]).toBeLessThan(660);
  });

  it("armsOut can fire again after release", () => {
    const d = new GestureDetector();
    expect(run(d, armsOut(), 0, 900).armsOut).toHaveLength(1);
    run(d, base(ADULT_STANDING), 933, 1500);
    expect(run(d, armsOut(), 1533, 2400).armsOut).toHaveLength(1);
  });

  it("handsUp needs 800 ms and fires once", () => {
    const d = new GestureDetector();
    const short = run(d, handsUp(), 0, 700);
    expect(short.handsUp).toEqual([]);
    const f = run(d, handsUp(), 733, 2500);
    expect(f.handsUp).toHaveLength(1);
    expect(f.handsUp[0]).toBeGreaterThanOrEqual(800);
  });

  it("a brief jumping hands-up does not trigger", () => {
    const d = new GestureDetector();
    const fired: number[] = [];
    for (let t = 0; t <= 3000; t += 33) {
      const pose = t % 600 < 300 ? handsUp() : base(ADULT_STANDING);
      if (d.update(pose, t).handsUp) fired.push(t);
    }
    expect(fired).toEqual([]);
  });

  it("tolerates a one-frame dropout inside a hold", () => {
    const d = new GestureDetector({ dropoutGraceMs: 150 });
    const fired: number[] = [];
    for (let t = 0; t <= 900; t += 33) {
      const pose = t === 330 ? null : armsOut();
      if (d.update(pose, t).armsOut) fired.push(t);
    }
    expect(fired).toHaveLength(1);
  });

  it("reports hold progress", () => {
    const d = new GestureDetector();
    d.update(armsOut(), 0);
    const e = d.update(armsOut(), 300);
    expect(e.armsOutProgress).toBeCloseTo(0.5, 2);
  });
});

describe("keyAction", () => {
  it("maps keyboard fallbacks", () => {
    expect(keyAction("Enter")).toBe("confirm");
    expect(keyAction(" ")).toBe("confirm");
    expect(keyAction("p")).toBe("pause");
    expect(keyAction("P")).toBe("pause");
    expect(keyAction("Escape")).toBe("exit");
    expect(keyAction("x")).toBeNull();
  });
});
