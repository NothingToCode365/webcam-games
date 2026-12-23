import type { Landmark } from "../tracking/types.ts";
import { fitDollToStage, landmarksToPose, type DollPose, type StageSize } from "./doll.ts";

export interface DollFrame {
  pose: DollPose;
  /** True when this frame repeats the last known pose because no body was seen. */
  frozen: boolean;
}

/**
 * Per-frame doll state. Both mitts are always wipers. When the tracker yields no body (null) or no usable
 * torso, the doll holds its last known pose. Nothing throws
 * and nothing ends: the game has no fail state.
 */
export class DollController {
  private last: DollFrame | null = null;

  update(landmarks: readonly Landmark[] | null, stage: StageSize): DollFrame | null {
    let pose: DollPose | null = null;
    if (landmarks) {
      try {
        pose = landmarksToPose(landmarks, stage);
      } catch {
        pose = null;
      }
    }
    if (!pose) {
      if (!this.last) return null;
      this.last = { ...this.last, frozen: true };
      return this.last;
    }
    this.last = { pose: fitDollToStage(pose, stage), frozen: false };
    return this.last;
  }

  latest(): DollFrame | null {
    return this.last;
  }
}
