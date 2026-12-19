import { PoseLandmarker, type NormalizedLandmark } from "@mediapipe/tasks-vision";
import type { Landmark, MultiPoseDetector, RawMultiPose } from "./types.ts";

/** Served from public/mediapipe. No CDN at runtime. Relative so it works under any base path. */
const fileset = {
  wasmLoaderPath: "mediapipe/vision_wasm_internal.js",
  wasmBinaryPath: "mediapipe/vision_wasm_internal.wasm",
};
const MODEL = "mediapipe/pose_landmarker_lite.task";

/** Two players, four hands. */
export const NUM_POSES = 2;

function landmarkerOptions(delegate: "GPU" | "CPU", canvas: HTMLCanvasElement) {
  return {
    baseOptions: { modelAssetPath: MODEL, delegate },
    runningMode: "VIDEO" as const,
    numPoses: NUM_POSES,
    canvas,
  };
}

function toLandmark(l: NormalizedLandmark): Landmark {
  return { x: l.x, y: l.y, z: l.z, visibility: l.visibility ?? 0 };
}

/**
 * MediaPipe Pose Landmarker with numPoses 2.
 * GPU delegate first; if that init throws, the CPU delegate is used.
 * The canvas is a private WebGL target and is never shown.
 */
export class LocalMultiPoseDetector implements MultiPoseDetector {
  readonly delegate: "GPU" | "CPU";
  private readonly landmarker: PoseLandmarker;
  private readonly video: HTMLVideoElement;
  private lastVideoTime = -1;
  private last: RawMultiPose = { poses: [] };

  private constructor(landmarker: PoseLandmarker, video: HTMLVideoElement, delegate: "GPU" | "CPU") {
    this.landmarker = landmarker;
    this.video = video;
    this.delegate = delegate;
  }

  static async create(video: HTMLVideoElement): Promise<LocalMultiPoseDetector> {
    const canvas = document.createElement("canvas");
    try {
      const lm = await PoseLandmarker.createFromOptions(fileset, landmarkerOptions("GPU", canvas));
      return new LocalMultiPoseDetector(lm, video, "GPU");
    } catch (gpuError) {
      console.warn("Pose GPU delegate failed, falling back to CPU", gpuError);
      const lm = await PoseLandmarker.createFromOptions(fileset, landmarkerOptions("CPU", canvas));
      return new LocalMultiPoseDetector(lm, video, "CPU");
    }
  }

  /** Detects once per new video frame; repeated calls return the last result. */
  detect(_timestampMs: number): RawMultiPose {
    if (this.video.readyState < 2) return this.last;
    if (this.video.currentTime === this.lastVideoTime) return this.last;
    this.lastVideoTime = this.video.currentTime;
    try {
      const result = this.landmarker.detectForVideo(this.video, performance.now());
      this.last = { poses: result.landmarks.map((pose) => pose.map(toLandmark)) };
    } catch {
      this.last = { poses: [] };
    }
    return this.last;
  }

  close(): void {
    this.landmarker.close();
  }
}

/** Deterministic detector for tests: returns queued pose lists in order, repeating the last. */
export class FakeMultiPoseDetector implements MultiPoseDetector {
  private index = 0;
  private readonly frames: RawMultiPose[];
  calls = 0;

  constructor(frames: readonly (readonly (readonly Landmark[])[])[]) {
    this.frames = frames.map((poses) => ({ poses }));
  }

  detect(_timestampMs: number): RawMultiPose {
    this.calls++;
    if (this.frames.length === 0) return { poses: [] };
    const f = this.frames[Math.min(this.index, this.frames.length - 1)]!;
    this.index++;
    return f;
  }
}
