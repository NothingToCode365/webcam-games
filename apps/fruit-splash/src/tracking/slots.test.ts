import { describe, expect, it } from "vitest";
import { fixturePerson } from "./fixtures.ts";
import { SlotAssigner, torsoCentroid } from "./slots.ts";

// Raw centre x is unmirrored: raw 0.7 appears on stage left.
const left = (t = 0) => fixturePerson(t, { centreX: 0.7 }); // stage x ~ 576
const right = (t = 0) => fixturePerson(t, { centreX: 0.3 }); // stage x ~ 1344
const stageX = (p: readonly { x: number }[] | null) => (p ? torsoCentroid(p as never).x : null);

describe("SlotAssigner", () => {
  it("assigns first appearance left-to-right on stage: leftmost is Player 0", () => {
    const a = new SlotAssigner().assign([right(), left()], 0);
    expect(stageX(a.slots[0])).toBeLessThan(stageX(a.slots[1])!);
  });

  it("single player takes Player 0", () => {
    const a = new SlotAssigner().assign([right()], 0);
    expect(a.slots[0]).not.toBeNull();
    expect(a.slots[1]).toBeNull();
  });

  it("keeps two side-by-side players locked when detection order flips every frame", () => {
    const s = new SlotAssigner();
    for (let i = 0; i < 60; i++) {
      const t = i * 33;
      const poses = i % 2 === 0 ? [left(t), right(t)] : [right(t), left(t)];
      const a = s.assign(poses, t);
      expect(stageX(a.slots[0])).toBeLessThan(960);
      expect(stageX(a.slots[1])).toBeGreaterThan(960);
    }
  });

  it("keeps the remaining player in their slot when the other leaves", () => {
    const s = new SlotAssigner();
    s.assign([left(), right()], 0);
    const a = s.assign([right(33)], 33);
    expect(a.slots[0]).toBeNull();
    expect(stageX(a.slots[1])).toBeGreaterThan(960);
  });

  it("gives a re-entering player their old slot within the memory window", () => {
    const s = new SlotAssigner();
    s.assign([left(), right()], 0);
    s.assign([left(33)], 33); // right player (slot 1) leaves
    const a = s.assign([right(1000), left(1000)], 1000); // returns, listed first
    expect(stageX(a.slots[1])).toBeGreaterThan(960);
    expect(stageX(a.slots[0])).toBeLessThan(960);
  });

  it("a player entering while the other stays takes the free slot", () => {
    const s = new SlotAssigner();
    s.assign([right()], 0); // single player on the right -> slot 0
    const a = s.assign([right(33), left(33)], 33);
    expect(stageX(a.slots[0])).toBeGreaterThan(960);
    expect(stageX(a.slots[1])).toBeLessThan(960);
  });

  it("forgets a slot after the memory window, then reassigns left-to-right", () => {
    const s = new SlotAssigner(1000);
    s.assign([right()], 0); // right-side player is slot 0
    s.assign([], 100);
    const a = s.assign([right(5000), left(5000)], 5000);
    expect(stageX(a.slots[0])).toBeLessThan(960);
  });

  it("ignores empty pose lists and caps at two poses", () => {
    const a = new SlotAssigner().assign([[], left(), right(), left()], 0);
    expect(a.slots.filter(Boolean)).toHaveLength(2);
  });
});
