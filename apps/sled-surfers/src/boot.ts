/** What the camera request came back with. */
export type CameraResult = "granted" | "denied" | "no-camera" | "failed";

/** Asks for the webcam once. */
export interface CameraSource {
  request(): Promise<CameraResult>;
}

export interface SecureContextInfo {
  isSecureContext: boolean;
  hasMediaDevices: boolean;
}

export type BootMode = "tracking" | "insecure" | "denied" | "no-camera";

/**
 * Asks for the camera once and says why it is unavailable when it is.
 * An insecure page (plain http on a LAN address) has no mediaDevices at all,
 * so it is reported separately instead of looking like a missing camera.
 */
export async function resolveBootMode(camera: CameraSource, context: SecureContextInfo): Promise<BootMode> {
  if (!context.isSecureContext || !context.hasMediaDevices) return "insecure";
  let result: CameraResult;
  try {
    result = await camera.request();
  } catch {
    return "denied";
  }
  if (result === "granted") return "tracking";
  if (result === "no-camera") return "no-camera";
  return "denied";
}

/** Title-screen banner text, or null when there is nothing to warn about. */
export function cameraBannerText(mode: BootMode | "dev"): string | null {
  switch (mode) {
    case "insecure":
      return "Camera needs a secure link!\nOpen https://webcam2.azizhome.net\n(or localhost on this computer)";
    case "denied":
      return "The camera is blocked.\nAllow the camera for this page,\nthen reload.";
    case "no-camera":
      return "No camera found.\nPlug in the webcam,\nthen reload.";
    default:
      return null;
  }
}
