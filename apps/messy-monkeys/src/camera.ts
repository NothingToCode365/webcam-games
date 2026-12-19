import type { CameraSource } from "./boot.ts";

/** One getUserMedia call. The video element stays in the page but is never drawn. */
export class BrowserCamera implements CameraSource {
  private readonly video: HTMLVideoElement;

  constructor(video: HTMLVideoElement) {
    this.video = video;
  }

  async request(): Promise<boolean> {
    const devices = navigator.mediaDevices;
    if (!devices?.getUserMedia) return false;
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
      return true;
    } catch {
      return false;
    }
  }
}
