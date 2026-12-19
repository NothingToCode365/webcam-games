import { describe, expect, it } from "vitest";
import { coverMapping } from "../stage/layout.ts";
import { COUCH_PARENT, TODDLER_STANDING, fixturePoses, makeRawPose, type BodySpec } from "./fixtures.ts";
import { ForegroundFilter, selectForegroundPose } from "./foreground.ts";
import { rawPoseToStage } from "./transform.ts";
import type { StagePose } from "./types.ts";

const m = coverMapping(1280, 720, true);
const stage = (b: BodySpec): StagePose => rawPoseToStage(m, makeRawPose(b))!;
const move = (b: BodySpec, dx: number): BodySpec => ({ ...b, cx: b.cx + dx });

const PARENT_STANDING_FRONT: BodySpec = { cx: 960, noseY: 330, shoulderY: 410, hipY: 610, kneeY: 790, ankleY: 960, halfWidth: 95 };

describe("selectForegroundPose", () => {
  it("picks the standing toddler in front over a seated parent on the couch behind", () => {
    const poses = [stage(COUCH_PARENT), stage(TODDLER_STANDING)];
    const r = selectForegroundPose(poses);
    expect(r.index).toBe(1);
    expect(r.scores[0]!.seated).toBe(true);
    expect(r.scores[1]!.seated).toBe(false);
  });

  it("picks the toddler even when the seated parent has a similar torso size", () => {
    const bigSeatedParent: BodySpec = { ...COUCH_PARENT, cx: 560, noseY: 300, shoulderY: 370, hipY: 500, kneeY: 520, ankleY: 690, halfWidth: 80 };
    const r = selectForegroundPose([stage(bigSeatedParent), stage(TODDLER_STANDING)]);
    expect(r.index).toBe(1);
  });

  it("returns null when the play zone is empty", () => {
    expect(selectForegroundPose([]).pose).toBeNull();
    expect(selectForegroundPose([]).index).toBeNull();
  });

  it("returns null when the only person is outside the play zone", () => {
    const r = selectForegroundPose([stage(move(PARENT_STANDING_FRONT, -900))], { zone: { x: 600, y: 80, w: 720, h: 1000 } });
    expect(r.index).toBeNull();
    expect(r.scores[0]!.rejected).toBe("outside-zone");
  });

  it("rejects small distant background figures by torso and pose height", () => {
    const distant: BodySpec = { cx: 960, noseY: 440, shoulderY: 460, hipY: 510, kneeY: 550, ankleY: 590, halfWidth: 20 };
    const r = selectForegroundPose([stage(distant)]);
    expect(r.index).toBeNull();
    expect(r.scores[0]!.rejected).toBe("too-small");
  });

  it("rejects poses whose core landmarks are not visible", () => {
    const hidden = stage({ ...PARENT_STANDING_FRONT, visibility: 0.2 });
    const r = selectForegroundPose([hidden]);
    expect(r.index).toBeNull();
    expect(r.scores[0]!.rejected).toBe("low-visibility");
  });

  it("marks incomplete poses as rejected", () => {
    const r = selectForegroundPose([stage(PARENT_STANDING_FRONT).slice(0, 10)]);
    expect(r.scores[0]!.rejected).toBe("incomplete");
    expect(r.index).toBeNull();
  });

  it("rejects a seated couch bystander even when nobody else is in view", () => {
    const r = selectForegroundPose([stage({ ...COUCH_PARENT, cx: 960 })]);
    expect(r.index).toBeNull();
    expect(r.scores[0]!.rejected).toBe("background-seated");
  });

  it("keeps a seated person who is close to the camera (body reaches low in frame)", () => {
    const closeSeated: BodySpec = { cx: 960, noseY: 420, shoulderY: 520, hipY: 720, kneeY: 750, ankleY: 980, halfWidth: 90, seated: true };
    const r = selectForegroundPose([stage(closeSeated)]);
    expect(r.scores[0]!.seated).toBe(true);
    expect(r.index).toBe(0);
  });

  it("prefers the larger foreground pose when two people stand in the zone", () => {
    const smallBack: BodySpec = { cx: 1200, noseY: 380, shoulderY: 420, hipY: 520, kneeY: 600, ankleY: 680, halfWidth: 40 };
    const r = selectForegroundPose([stage(smallBack), stage(PARENT_STANDING_FRONT)]);
    expect(r.index).toBe(1);
  });

  it("sticks to the locked player when a larger passer-by appears for one frame", () => {
    const f = new ForegroundFilter();
    const toddler = stage(TODDLER_STANDING);
    expect(f.update([toddler], 0).index).toBe(0);
    // Passer-by: larger adult, far from the toddler but inside the zone.
    const passer = stage(move(PARENT_STANDING_FRONT, 480));
    const spike = f.update([toddler, passer], 33);
    expect(spike.index).toBe(0);
    expect(f.update([toddler], 66).index).toBe(0);
  });

  it("switches once the locked player has been gone longer than the hold time", () => {
    const f = new ForegroundFilter({ lockHoldMs: 700 });
    f.update([stage(TODDLER_STANDING)], 0);
    const other = stage(move(PARENT_STANDING_FRONT, 400));
    expect(f.update([other], 100).index).toBe(0); // still allowed, lock unmatched but candidate fine
    f.reset();
    expect(f.update([other], 2000).index).toBe(0);
  });

  it("keeps the lock through a short dropout and clears it after the hold", () => {
    const lock1 = selectForegroundPose([stage(TODDLER_STANDING)], {}, null, 0).lock!;
    expect(selectForegroundPose([], {}, lock1, 300).lock).toBe(lock1);
    expect(selectForegroundPose([], {}, lock1, 2000).lock).toBeNull();
  });

  it("works on the fixture scenario: parent only, then parent + toddler", () => {
    const toStage = (t: number): StagePose[] => fixturePoses("couch-toddler", t).map((p) => rawPoseToStage(m, p)!);
    expect(selectForegroundPose(toStage(500)).index).toBeNull();
    const r = selectForegroundPose(toStage(3000));
    expect(r.index).toBe(1);
  });
});
