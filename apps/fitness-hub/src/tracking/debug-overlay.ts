import { Container, Graphics, Text, TextStyle } from "pixi.js";
import type { CalibrationState } from "./calibration.ts";
import type { ForegroundResult } from "./foreground.ts";
import { PoseIndex, type StagePose } from "./types.ts";
import type { Rect } from "../stage/layout.ts";

const BONES: readonly [number, number][] = [
  [PoseIndex.leftShoulder, PoseIndex.rightShoulder],
  [PoseIndex.leftShoulder, PoseIndex.leftElbow],
  [PoseIndex.leftElbow, PoseIndex.leftWrist],
  [PoseIndex.rightShoulder, PoseIndex.rightElbow],
  [PoseIndex.rightElbow, PoseIndex.rightWrist],
  [PoseIndex.leftShoulder, PoseIndex.leftHip],
  [PoseIndex.rightShoulder, PoseIndex.rightHip],
  [PoseIndex.leftHip, PoseIndex.rightHip],
  [PoseIndex.leftHip, PoseIndex.leftKnee],
  [PoseIndex.leftKnee, PoseIndex.leftAnkle],
  [PoseIndex.leftAnkle, PoseIndex.leftHeel],
  [PoseIndex.leftHeel, PoseIndex.leftFootIndex],
  [PoseIndex.rightHip, PoseIndex.rightKnee],
  [PoseIndex.rightKnee, PoseIndex.rightAnkle],
  [PoseIndex.rightAnkle, PoseIndex.rightHeel],
  [PoseIndex.rightHeel, PoseIndex.rightFootIndex],
  [PoseIndex.nose, PoseIndex.leftShoulder],
  [PoseIndex.nose, PoseIndex.rightShoulder],
];

const LOWER = new Set<number>([
  PoseIndex.leftHip, PoseIndex.rightHip, PoseIndex.leftKnee, PoseIndex.rightKnee,
  PoseIndex.leftAnkle, PoseIndex.rightAnkle, PoseIndex.leftHeel, PoseIndex.rightHeel,
  PoseIndex.leftFootIndex, PoseIndex.rightFootIndex,
]);

const UPPER_COLOR = 0xff6f61; // P1 coral
const LOWER_COLOR = 0x4fb3f6; // P2 sky blue
const LOW_VIS_COLOR = 0x8a8a8a;
const REJECT_COLOR = 0xffc93c;
const BOX_COLOR = 0xfff6e3;
const ESPRESSO = 0x2d1b10;

export interface DebugOverlayInput {
  poses: readonly StagePose[];
  foreground: ForegroundResult | null;
  /** Smoothed active pose, drawn instead of the raw active pose when present. */
  activeSmoothed: StagePose | null;
  calibration: CalibrationState;
  calibrationBox: Rect;
  playZone: Rect;
}

/** Debug drawing of the pose pipeline in layers.ar. Placeholder styling until the Designer's calibration art is wired in. */
export class PoseDebugOverlay {
  readonly view = new Container();
  private readonly zones = new Graphics();
  private readonly skeletons = new Graphics();
  private readonly ring = new Graphics();
  private readonly label: Text;

  constructor() {
    this.view.label = "pose-debug-overlay";
    this.label = new Text({
      text: "",
      style: new TextStyle({ fontFamily: "ui-monospace, Menlo, monospace", fontSize: 24, fill: 0xffffff, stroke: { color: 0x000000, width: 4 }, lineHeight: 30 }),
    });
    this.view.addChild(this.zones, this.skeletons, this.ring, this.label);
  }

  update(input: DebugOverlayInput): void {
    const { calibrationBox: b, playZone: z } = input;
    this.zones.clear();
    this.zones.rect(z.x, z.y, z.w, z.h).stroke({ width: 3, color: 0x5fd6a6, alpha: 0.6 });
    // Calibration box: espresso under-stroke + cream core, per the AR guide contrast rule.
    this.zones.roundRect(b.x, b.y, b.w, b.h, 24).stroke({ width: 12, color: ESPRESSO, alpha: 0.8 });
    this.zones.roundRect(b.x, b.y, b.w, b.h, 24).stroke({ width: 5, color: BOX_COLOR, alpha: 0.95 });

    this.skeletons.clear();
    const activeIndex = input.foreground?.index ?? null;
    input.poses.forEach((pose, i) => {
      if (i === activeIndex) this.drawSkeleton(input.activeSmoothed ?? pose, false);
      else this.drawSkeleton(pose, true);
    });

    // Progress ring near the top of the calibration box.
    const cx = b.x + b.w / 2;
    const cy = b.y + 70;
    const r = 44;
    const p = input.calibration.progress;
    this.ring.clear();
    this.ring.circle(cx, cy, r).stroke({ width: 12, color: ESPRESSO, alpha: 0.75 });
    this.ring.circle(cx, cy, r).stroke({ width: 6, color: BOX_COLOR, alpha: 0.6 });
    if (p > 0) {
      this.ring.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * p).stroke({ width: 8, color: p >= 1 ? 0x4ccb63 : 0xffd64a });
    }

    const cal = input.calibration;
    const base = cal.baseline;
    const rejected = (input.foreground?.scores ?? []).filter((s) => s.index !== activeIndex);
    const lines = [
      "calibration " + cal.phase + " " + Math.round(cal.progress * 100) + "%" + (cal.reason ? " (" + cal.reason + ")" : ""),
      base
        ? "baseline torso " + base.torsoHeight.toFixed(1) + "  noseY " + base.noseY.toFixed(0) + "  ankleY " + (base.ankleY === null ? "null (feet clipped)" : base.ankleY.toFixed(0))
        : "baseline -",
      "poses " + input.poses.length + "  active " + (activeIndex === null ? "none" : String(activeIndex)) + "  rejected " + rejected.length,
    ];
    for (const s of input.foreground?.scores ?? []) {
      lines.push(
        "  #" + s.index + " torso " + s.metrics.torsoHeight.toFixed(0) + (s.seated ? " seated" : "") + " score " + s.score.toFixed(0) + (s.rejected ? " rejected:" + s.rejected : s.index === activeIndex ? " ACTIVE" : " not chosen"),
      );
    }
    this.label.text = lines.join("\n");
    this.label.position.set(1240, 846);
  }

  private drawSkeleton(pose: StagePose, rejected: boolean): void {
    const g = this.skeletons;
    for (const [a, c] of BONES) {
      const la = pose[a];
      const lc = pose[c];
      if (!la || !lc) continue;
      const low = la.visibility < 0.5 || lc.visibility < 0.5;
      const color = rejected ? REJECT_COLOR : low ? LOW_VIS_COLOR : LOWER.has(c) ? LOWER_COLOR : UPPER_COLOR;
      g.moveTo(la.x, la.y).lineTo(lc.x, lc.y).stroke({ width: rejected ? 4 : 7, color, alpha: rejected ? 0.7 : low ? 0.5 : 0.95 });
    }
    pose.forEach((l, i) => {
      if (i > PoseIndex.rightFootIndex) return;
      const low = l.visibility < 0.5;
      const color = rejected ? REJECT_COLOR : low ? LOW_VIS_COLOR : LOWER.has(i) ? LOWER_COLOR : UPPER_COLOR;
      g.circle(l.x, l.y, rejected ? 5 : 8).fill({ color, alpha: rejected ? 0.7 : low ? 0.5 : 1 });
    });
    if (rejected) {
      // Dashed-looking outline box around the rejected pose.
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const l of pose) {
        minX = Math.min(minX, l.x); minY = Math.min(minY, l.y); maxX = Math.max(maxX, l.x); maxY = Math.max(maxY, l.y);
      }
      g.rect(minX - 16, minY - 16, maxX - minX + 32, maxY - minY + 32).stroke({ width: 3, color: REJECT_COLOR, alpha: 0.8 });
    }
  }
}
