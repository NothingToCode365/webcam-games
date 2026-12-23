import { PoseTracker } from "./tracker.ts";
import type { PoseDetector, Skeleton } from "./types.ts";

/** HTMLMediaElement.HAVE_CURRENT_DATA. Earlier frames are not safe to detect. */
const HAVE_CURRENT_DATA = 2;

export interface VideoFrame {
  readyState: number;
  currentTime: number;
}

/**
 * One detection per new video frame. Repeating a frame would feed the same
 * raw landmarks into the smoother twice and stretch the time constant.
 */
export class TrackingSession {
  private lastVideoTime = -1;
  private readonly video: VideoFrame;
  private readonly tracker: PoseTracker;

  constructor(video: VideoFrame, detector: PoseDetector) {
    this.video = video;
    this.tracker = new PoseTracker(detector);
  }

  tick(timestampMs: number): Skeleton | null {
    if (this.video.readyState < HAVE_CURRENT_DATA) return this.tracker.latest();
    if (this.video.currentTime === this.lastVideoTime) return this.tracker.latest();
    this.lastVideoTime = this.video.currentTime;
    return this.tracker.update(timestampMs);
  }
}
