import {
  PoseLandmarker,
  type NormalizedLandmark,
} from "@mediapipe/tasks-vision";
import type { Landmark, PoseDetector, RawPose } from "./types.ts";

/** Served from public/mediapipe. No CDN at runtime. */
const WASM_LOADER = "/mediapipe/vision_wasm_internal.js";
const WASM_BINARY = "/mediapipe/vision_wasm_internal.wasm";
const MODEL = "/mediapipe/pose_landmarker_lite.task";

const fileset = {
  wasmLoaderPath: WASM_LOADER,
  wasmBinaryPath: WASM_BINARY,
};

function landmarkerOptions(delegate: "GPU" | "CPU", canvas: HTMLCanvasElement) {
  return {
    baseOptions: {
      modelAssetPath: MODEL,
      delegate,
    },
    runningMode: "VIDEO" as const,
    numPoses: 1,
    canvas,
  };
}

function toLandmark(landmark: NormalizedLandmark): Landmark {
  return {
    x: landmark.x,
    y: landmark.y,
    z: landmark.z,
    visibility: landmark.visibility ?? 0,
  };
}

/**
 * MediaPipe Pose Landmarker (33 landmarks), not Holistic.
 * GPU delegate first; if that init throws, the CPU delegate is used instead.
 * The canvas is a private WebGL target and is never shown.
 */
export class LocalPoseDetector implements PoseDetector {
  private readonly landmarker: PoseLandmarker;
  private readonly video: HTMLVideoElement;

  private constructor(landmarker: PoseLandmarker, video: HTMLVideoElement) {
    this.landmarker = landmarker;
    this.video = video;
  }

  static async create(video: HTMLVideoElement): Promise<LocalPoseDetector> {
    const canvas = document.createElement("canvas");
    let landmarker: PoseLandmarker;
    try {
      landmarker = await PoseLandmarker.createFromOptions(
        fileset,
        landmarkerOptions("GPU", canvas),
      );
    } catch {
      landmarker = await PoseLandmarker.createFromOptions(
        fileset,
        landmarkerOptions("CPU", canvas),
      );
    }
    return new LocalPoseDetector(landmarker, video);
  }

  detect(timestampMs: number): RawPose {
    try {
      const result = this.landmarker.detectForVideo(this.video, timestampMs);
      const pose = result.landmarks[0];
      if (!pose || pose.length === 0) return { landmarks: null };
      return { landmarks: pose.map(toLandmark) };
    } catch {
      return { landmarks: null };
    }
  }
}
