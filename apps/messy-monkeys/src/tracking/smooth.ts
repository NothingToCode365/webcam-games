import type { Landmark } from "./types.ts";

/**
 * Time-based exponential moving average.
 *
 * τ = 50 ms. At 30 fps that reaches 90% of a 0.5 step in 4 frames (N = 4)
 * and holds a still landmark with σ = 0.03 Gaussian noise under 0.02 RMS.
 * Visibility is not filtered: it is a confidence score, not a position.
 */
export const SMOOTHING_TAU_SECONDS = 0.05;

class Channel {
  private value: number | null = null;
  private timeMs: number | null = null;

  filter(sample: number, timestampMs: number): number {
    if (this.value === null || this.timeMs === null) {
      this.value = sample;
      this.timeMs = timestampMs;
      return sample;
    }
    const dtSeconds = Math.max(0, (timestampMs - this.timeMs) / 1000);
    this.timeMs = timestampMs;
    const alpha = 1 - Math.exp(-dtSeconds / SMOOTHING_TAU_SECONDS);
    this.value = alpha * sample + (1 - alpha) * this.value;
    return this.value;
  }

  reset(): void {
    this.value = null;
    this.timeMs = null;
  }
}

export class LandmarkSmoother {
  private readonly channels: Channel[] = [];

  smooth(landmarks: readonly Landmark[], timestampMs: number): Landmark[] {
    const needed = landmarks.length * 3;
    while (this.channels.length < needed) this.channels.push(new Channel());
    return landmarks.map((landmark, index) => ({
      x: this.channels[index * 3].filter(landmark.x, timestampMs),
      y: this.channels[index * 3 + 1].filter(landmark.y, timestampMs),
      z: this.channels[index * 3 + 2].filter(landmark.z, timestampMs),
      visibility: landmark.visibility,
    }));
  }

  reset(): void {
    for (const channel of this.channels) channel.reset();
  }
}
