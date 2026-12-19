import { PoseLandmarker, type NormalizedLandmark } from "@mediapipe/tasks-vision";
import type { PoseDetector, RawLandmark, RawPose, RawPoseFrame } from "./types.ts";

/** Served from public/mediapipe. No CDN at runtime. Relative so it works under any base path. */
const fileset = {
  wasmLoaderPath: "mediapipe/vision_wasm_internal.js",
  wasmBinaryPath: "mediapipe/vision_wasm_internal.wasm",
};
const MODEL = "mediapipe/pose_landmarker_lite.task";

export interface PoseLandmarkerConfig {
  /** 1 for F-2 (single active player); 2 later for two-player lane locking (F-6). */
  numPoses: number;
}

export const DEFAULT_NUM_POSES = 1;

function landmarkerOptions(delegate: "GPU" | "CPU", canvas: HTMLCanvasElement, numPoses: number) {
  return {
    baseOptions: { modelAssetPath: MODEL, delegate },
    runningMode: "VIDEO" as const,
    numPoses,
    canvas,
  };
}

function toLandmark(l: NormalizedLandmark): RawLandmark {
  return { x: l.x, y: l.y, z: l.z, visibility: l.visibility ?? 0 };
}

/**
 * Self-hosted MediaPipe Pose Landmarker returning all 33 landmarks per pose.
 * GPU delegate first; if that init throws, the CPU delegate is used.
 * The canvas is a private WebGL target and is never shown.
 */
export class LocalPoseDetector implements PoseDetector {
  readonly delegate: "GPU" | "CPU";
  readonly numPoses: number;
  private readonly landmarker: PoseLandmarker;
  private readonly video: HTMLVideoElement;
  private lastVideoTime = -1;
  private last: RawPoseFrame = { timestampMs: 0, poses: [] };

  private constructor(landmarker: PoseLandmarker, video: HTMLVideoElement, delegate: "GPU" | "CPU", numPoses: number) {
    this.landmarker = landmarker;
    this.video = video;
    this.delegate = delegate;
    this.numPoses = numPoses;
  }

  static async create(video: HTMLVideoElement, config: Partial<PoseLandmarkerConfig> = {}): Promise<LocalPoseDetector> {
    const numPoses = Math.max(1, Math.floor(config.numPoses ?? DEFAULT_NUM_POSES));
    const canvas = document.createElement("canvas");
    try {
      const lm = await PoseLandmarker.createFromOptions(fileset, landmarkerOptions("GPU", canvas, numPoses));
      return new LocalPoseDetector(lm, video, "GPU", numPoses);
    } catch (gpuError) {
      console.warn("Pose GPU delegate failed, falling back to CPU", gpuError);
      const lm = await PoseLandmarker.createFromOptions(fileset, landmarkerOptions("CPU", canvas, numPoses));
      return new LocalPoseDetector(lm, video, "CPU", numPoses);
    }
  }

  /** Detects once per new video frame; repeated calls return the last result. */
  detect(timestampMs: number): RawPoseFrame {
    if (this.video.readyState < 2) return this.last;
    if (this.video.currentTime === this.lastVideoTime) return this.last;
    this.lastVideoTime = this.video.currentTime;
    try {
      const result = this.landmarker.detectForVideo(this.video, performance.now());
      this.last = { timestampMs, poses: result.landmarks.map((pose) => pose.map(toLandmark)) };
    } catch {
      this.last = { timestampMs, poses: [] };
    }
    return this.last;
  }

  close(): void {
    this.landmarker.close();
  }
}

/**
 * Deterministic detector for tests.
 * Frames are returned in order, then the last one repeats.
 */
export class FakePoseDetector implements PoseDetector {
  private index = 0;
  calls = 0;
  private readonly frames: readonly (readonly RawPose[])[];

  constructor(frames: readonly (readonly RawPose[])[]) {
    this.frames = frames;
  }

  detect(timestampMs: number): RawPoseFrame {
    this.calls++;
    if (this.frames.length === 0) return { timestampMs, poses: [] };
    const f = this.frames[Math.min(this.index, this.frames.length - 1)]!;
    this.index++;
    return { timestampMs, poses: f };
  }

  reset(): void {
    this.index = 0;
  }
}
