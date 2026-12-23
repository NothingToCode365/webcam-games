import {
  StandingCalibrator,
  type CalibrationBaseline,
  type CalibrationConfig,
  type CalibrationState,
} from "../tracking/calibration.ts";
import type { Rect } from "../stage/layout.ts";
import type { StagePose } from "../tracking/types.ts";

/** 2P calibration zones from the Designer's hub/ui-tunables.json (calibration.frame_2p.zones_px). */
export const CALIBRATION_BOX_2P_P1: Rect = { x: 400, y: 236, w: 500, h: 744 };
export const CALIBRATION_BOX_2P_P2: Rect = { x: 1020, y: 236, w: 500, h: 744 };

export interface DualCalibrationState {
  p1: CalibrationBaseline | null;
  p2: CalibrationBaseline | null;
  /** 0..1 */
  p1Progress01: number;
  p2Progress01: number;
  bothReady: boolean;
  p1State: CalibrationState;
  p2State: CalibrationState;
}

export interface DualCalibratorOptions {
  p1?: Partial<CalibrationConfig>;
  p2?: Partial<CalibrationConfig>;
}

/** Two independent StandingCalibrators, one per 2P zone. Heights may differ freely. */
export class DualStandingCalibrator {
  readonly p1: StandingCalibrator;
  readonly p2: StandingCalibrator;

  constructor(opts: DualCalibratorOptions = {}) {
    this.p1 = new StandingCalibrator({ box: CALIBRATION_BOX_2P_P1, ...opts.p1 });
    this.p2 = new StandingCalibrator({ box: CALIBRATION_BOX_2P_P2, ...opts.p2 });
  }

  update(poses: { p1: StagePose | null; p2: StagePose | null }, tMs: number): DualCalibrationState {
    const a = this.p1.update(poses.p1, tMs);
    const b = this.p2.update(poses.p2, tMs);
    return {
      p1: a.baseline,
      p2: b.baseline,
      p1Progress01: a.baseline ? 1 : a.progress,
      p2Progress01: b.baseline ? 1 : b.progress,
      bothReady: a.baseline !== null && b.baseline !== null,
      p1State: a,
      p2State: b,
    };
  }

  reset(): void {
    this.p1.reset();
    this.p2.reset();
  }
}
