import { PoseLandmarker } from "@mediapipe/tasks-vision";
import { Graphics, type Application } from "pixi.js";
import type { Skeleton } from "./tracking/types.ts";

const MIN_VISIBILITY = 0.3;

/** Pose overlay drawn in Pixi. Created only when `?debug=1` is set. */
export class DebugSkeleton {
  private readonly graphics: Graphics;

  constructor(app: Application) {
    this.graphics = new Graphics();
    app.stage.addChild(this.graphics);
  }

  draw(skeleton: Skeleton | null, width: number, height: number): void {
    const graphics = this.graphics;
    graphics.clear();
    if (!skeleton) return;

    const at = (index: number): { x: number; y: number } | null => {
      const point = skeleton.landmarks[index];
      if (!point || point.visibility < MIN_VISIBILITY) return null;
      return { x: point.x * width, y: point.y * height };
    };

    for (const bone of PoseLandmarker.POSE_CONNECTIONS) {
      const start = at(bone.start);
      const end = at(bone.end);
      if (!start || !end) continue;
      graphics
        .moveTo(start.x, start.y)
        .lineTo(end.x, end.y)
        .stroke({ width: 6, color: 0xffffff, cap: "round", join: "round" });
    }

    for (let index = 0; index < skeleton.landmarks.length; index += 1) {
      const point = at(index);
      if (!point) continue;
      graphics.circle(point.x, point.y, 7).fill({ color: 0xffe08a });
    }
  }
}
