import { StandingCalibrator, type CalibrationBaseline, type CalibrationState } from "./calibration.ts";
import { ForegroundFilter, type ForegroundResult, type PlayZoneConfig } from "./foreground.ts";
import { PoseSmoother } from "./smooth.ts";
import { mappingForFrame, rawFrameToStage } from "./transform.ts";
import type { PoseDetector, StagePose } from "./types.ts";
import { TwoPlayerSlotTracker, type TwoPlayerFrame } from "../pose/two-player-tracker.ts";

export interface TwoPlayerPoses {
  p1: StagePose | null;
  p2: StagePose | null;
}

/** One processed frame from the full-body pipeline. */
export interface TrackedFrame {
  timestampMs: number;
  /** All detected poses mapped to mirrored stage coordinates. */
  poses: StagePose[];
  foreground: ForegroundResult;
  /** Smoothed active player, or null when nobody qualifies. */
  active: StagePose | null;
  calibration: CalibrationState;
  /** F-6: lane-locked two-player slots (left = P1, right = P2). Does not affect active. */
  twoPlayer: TwoPlayerFrame;
}

export interface PipelineOptions {
  playZone?: Partial<PlayZoneConfig>;
  calibrator?: StandingCalibrator;
  smoothingTauMs?: number;
}

/**
 * Detector -> stage mapping -> foreground filter -> smoothing -> standing calibration.
 * Pure of DOM apart from the detector, so games and tests share it.
 */
export class PosePipeline {
  readonly calibrator: StandingCalibrator;
  private readonly detector: PoseDetector;
  private readonly foreground: ForegroundFilter;
  private readonly smoother: PoseSmoother;
  private lastActiveKey: number | null = null;
  private lastActiveSeenMs = 0;
  readonly twoPlayer: TwoPlayerSlotTracker;

  constructor(detector: PoseDetector, opts: PipelineOptions = {}) {
    this.detector = detector;
    this.foreground = new ForegroundFilter(opts.playZone ?? {});
    this.smoother = new PoseSmoother(opts.smoothingTauMs !== undefined ? { tauMs: opts.smoothingTauMs } : {});
    this.calibrator = opts.calibrator ?? new StandingCalibrator();
    this.twoPlayer = new TwoPlayerSlotTracker(opts.smoothingTauMs !== undefined ? { smoothingTauMs: opts.smoothingTauMs } : {});
  }

  process(timestampMs: number, videoWidth: number, videoHeight: number): TrackedFrame {
    const raw = this.detector.detect(timestampMs);
    const poses = rawFrameToStage(mappingForFrame(videoWidth, videoHeight, true), raw);
    const fg = this.foreground.update(poses, timestampMs);

    let active: StagePose | null = null;
    if (fg.pose) {
      // Restart smoothing when the active player was lost for a while, so a new
      // person is not blended with the previous one's positions.
      if (this.lastActiveKey === null || timestampMs - this.lastActiveSeenMs > 500) this.smoother.reset();
      this.lastActiveKey = fg.index;
      this.lastActiveSeenMs = timestampMs;
      active = this.smoother.filter(fg.pose, timestampMs);
    }

    const calibration = this.calibrator.update(active, timestampMs);
    const two = this.twoPlayer.update(poses, timestampMs);
    return { timestampMs, poses, foreground: fg, active, calibration, twoPlayer: two };
  }

  get baseline(): CalibrationBaseline | null {
    return this.calibrator.current.baseline;
  }
}
