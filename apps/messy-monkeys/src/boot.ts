export type BootMode = "zoo-only" | "tracking";

/** Asks for the webcam once. True when a stream is running. */
export interface CameraSource {
  request(): Promise<boolean>;
}

/**
 * Camera denial or any failure is the zoo by itself: a colored enclosure,
 * never an error screen. The camera is requested once.
 */
export async function resolveBootMode(camera: CameraSource): Promise<BootMode> {
  try {
    const granted = await camera.request();
    return granted ? "tracking" : "zoo-only";
  } catch {
    return "zoo-only";
  }
}
