import type { CameraResult, CameraSource } from "./boot.ts";

/** One getUserMedia call. The video element is the visible, mirrored AR backdrop. */
export class BrowserCamera implements CameraSource {
  private readonly video: HTMLVideoElement;

  constructor(video: HTMLVideoElement) {
    this.video = video;
  }

  async request(): Promise<CameraResult> {
    const devices = navigator.mediaDevices;
    if (!devices?.getUserMedia) return "failed";
    try {
      const stream = await devices.getUserMedia({
        audio: false,
        video: {
          facingMode: "user",
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
      });
      this.video.srcObject = stream;
      await this.video.play();
      return "granted";
    } catch (error) {
      const name = error instanceof DOMException ? error.name : "";
      if (name === "NotFoundError" || name === "OverconstrainedError" || name === "DevicesNotFoundError") return "no-camera";
      if (name === "NotAllowedError" || name === "SecurityError" || name === "PermissionDeniedError") return "denied";
      return "failed";
    }
  }

  /** True once a live stream is attached. */
  get active(): boolean {
    const s = this.video.srcObject;
    return s instanceof MediaStream && s.getVideoTracks().some((t) => t.readyState === "live");
  }
}
