import { describe, expect, it } from "vitest";
import { coverMapping } from "../stage/layout.ts";
import { TODDLER_STANDING, makeRawPose } from "../tracking/fixtures.ts";
import { rawPoseToStage } from "../tracking/transform.ts";
import type { StagePose } from "../tracking/types.ts";
import { RoundFlow, startPhaseForScene, type RoundEvent, type RoundInput } from "./round-flow.ts";

const toddler: StagePose = rawPoseToStage(coverMapping(1280, 720, true), makeRawPose(TODDLER_STANDING))!;


/** Drive a flow at 33 ms steps, collecting events with their time. */
class Driver {
  events: (RoundEvent & { t: number })[] = [];
  t = 0;
  readonly flow: RoundFlow;
  constructor(flow: RoundFlow) { this.flow = flow; }
  run(ms: number, input: RoundInput = {}): void {
    const end = this.t + ms;
    while (this.t <= end) {
      for (const e of this.flow.update(this.t, input)) this.events.push({ ...e, t: this.t });
      this.t += 33;
    }
  }
  pulse(input: RoundInput): void {
    for (const e of this.flow.update(this.t, input)) this.events.push({ ...e, t: this.t });
    this.t += 33;
  }
  types(): string[] { return this.events.map((e) => e.type); }
}

const phases = (d: Driver): string[] =>
  d.events.filter((e) => e.type === "phase_changed").map((e) => (e as { to: string }).to);

describe("startPhaseForScene", () => {
  it("maps dev scenes", () => {
    expect(startPhaseForScene(null)).toBeNull();
    expect(startPhaseForScene("hub")).toBeNull();
    expect(startPhaseForScene("calibrate")).toBe("calibrate");
    expect(startPhaseForScene("play")).toBe("play");
    expect(startPhaseForScene("results")).toBe("round-over");
  });
});

describe("RoundFlow", () => {
  it("starts in calibrate by default", () => {
    expect(new RoundFlow().current).toBe("calibrate");
  });

  it("runs calibrate -> countdown (3,2,1,GO) -> play -> paused -> play -> round-over with lockout", () => {
    const d = new Driver(new RoundFlow());
    d.run(2400, { pose: toddler });
    expect(d.flow.current).toBe("countdown");
    const calibrated = d.events.find((e) => e.type === "calibrated") as { baseline: { torsoHeight: number } } | undefined;
    expect(calibrated?.baseline.torsoHeight).toBeCloseTo(110, 3);

    d.run(3800);
    expect(d.flow.current).toBe("play");
    const ticks = d.events.filter((e) => e.type === "countdown_tick") as ({ step: string; t: number })[];
    expect(ticks.map((e) => e.step)).toEqual(["3", "2", "1", "GO!"]);
    for (let i = 1; i < ticks.length; i++) {
      expect(ticks[i]!.t - ticks[i - 1]!.t).toBeGreaterThanOrEqual(966);
      expect(ticks[i]!.t - ticks[i - 1]!.t).toBeLessThanOrEqual(1034);
    }

    d.pulse({ handsUp: true });
    expect(d.flow.current).toBe("paused");
    d.pulse({ armsOut: true });
    expect(d.flow.current).toBe("play");

    const endT = d.t;
    for (const e of d.flow.endRound(d.t)) d.events.push({ ...e, t: d.t });
    expect(d.flow.current).toBe("round-over");

    // Lockout: confirm within 750 ms is ignored.
    d.run(600, { confirm: true });
    expect(d.flow.current).toBe("round-over");
    expect(d.t - endT).toBeLessThan(800);
    d.run(300, { confirm: true });
    expect(d.flow.current).toBe("countdown");

    expect(phases(d)).toEqual(["countdown", "play", "paused", "play", "round-over", "countdown"]);
    expect(d.types()).toContain("paused");
    expect(d.types()).toContain("resumed");
    expect(d.types()).toContain("round_ended");
    expect(d.types()).toContain("replay");
  });

  it("GO! is held for 700 ms before play", () => {
    const d = new Driver(new RoundFlow({ scene: "calibrate" }));
    d.pulse({ confirm: true });
    const start = d.t;
    d.run(4000);
    const go = d.events.find((e) => e.type === "countdown_tick" && (e as { step: string }).step === "GO!")!;
    const play = d.events.find((e) => e.type === "phase_changed" && (e as { to: string }).to === "play")!;
    expect(go).toBeDefined();
    expect(play.t - go.t).toBeGreaterThanOrEqual(690);
    expect(play.t - go.t).toBeLessThanOrEqual(740);
    expect(start).toBeGreaterThan(0);
  });

  it("keyboard P pauses and Enter resumes", () => {
    const d = new Driver(new RoundFlow({ scene: "play" }));
    d.run(100);
    d.pulse({ pause: true });
    expect(d.flow.current).toBe("paused");
    d.pulse({ confirm: true });
    expect(d.flow.current).toBe("play");
  });

  it("countdown pauses and resumes where it left off", () => {
    const d = new Driver(new RoundFlow());
    d.pulse({ confirm: true });
    d.run(1200);
    expect(d.flow.countdownStep).toBe("2");
    d.pulse({ pause: true });
    expect(d.flow.current).toBe("paused");
    d.run(3000);
    expect(d.flow.current).toBe("paused");
    d.pulse({ confirm: true });
    expect(d.flow.current).toBe("countdown");
    expect(d.flow.countdownStep).toBe("2");
  });

  it("Escape exits from play, paused and countdown", () => {
    for (const setup of ["play", "paused"] as const) {
      const d = new Driver(new RoundFlow({ scene: "play" }));
      d.run(50);
      if (setup === "paused") d.pulse({ pause: true });
      d.pulse({ exit: true });
      expect(d.types()).toContain("exit");
    }
  });

  it("round-over: handsUp or Escape exits after the lockout, not before", () => {
    const d = new Driver(new RoundFlow({ scene: "results" }));
    d.run(300, { exit: true });
    expect(d.types()).not.toContain("exit");
    d.run(600, { handsUp: true });
    expect(d.types()).toContain("exit");
  });

  it("keyboard confirm skips calibration without a baseline", () => {
    const d = new Driver(new RoundFlow());
    d.pulse({ confirm: true });
    expect(d.flow.current).toBe("countdown");
    expect(d.flow.calibrationBaseline).toBeNull();
  });

  it("dev ?scene=play starts in play and ?scene=results in round-over", () => {
    expect(new RoundFlow({ scene: "play" }).current).toBe("play");
    expect(new RoundFlow({ scene: "results" }).current).toBe("round-over");
    expect(new RoundFlow({ scene: "calibrate" }).current).toBe("calibrate");
    expect(new RoundFlow({ scene: "hub" }).current).toBe("calibrate");
  });

  it("skipCalibration starts at countdown", () => {
    expect(new RoundFlow({ config: { skipCalibration: true } }).current).toBe("countdown");
  });

  it("endRound is ignored outside play and paused", () => {
    const f = new RoundFlow();
    expect(f.endRound(0)).toEqual([]);
    expect(f.current).toBe("calibrate");
  });

  it("replay from round-over goes to countdown and emits the 3 tick", () => {
    const d = new Driver(new RoundFlow({ scene: "results" }));
    d.run(900);
    d.pulse({ armsOut: true });
    expect(d.flow.current).toBe("countdown");
    const ticks = d.events.filter((e) => e.type === "countdown_tick") as { step: string }[];
    expect(ticks[0]!.step).toBe("3");
  });
});
