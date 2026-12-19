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

/** Where body input comes from. "dev" means no camera was requested (keyboard/mouse/fixture). */
export type BootMode = "tracking" | "insecure" | "denied" | "no-camera" | "dev";

export const HUB_URL = "https://fitness.azizhome.net";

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

export interface Banner {
  title: string;
  lines: string[];
  /** Shown under the message: what still works without the camera. */
  hint: string | null;
}

const DESKTOP_HINT = "You can still browse with the keyboard: add ?input=keyboard";

/** User-facing banner for a boot mode, or null when there is nothing to warn about. */
export function cameraBanner(mode: BootMode): Banner | null {
  switch (mode) {
    case "insecure":
      return {
        title: "Camera needs a secure link!",
        lines: ["Open " + HUB_URL, "(or localhost on this computer)"],
        hint: DESKTOP_HINT,
      };
    case "denied":
      return {
        title: "The camera is blocked.",
        lines: ["Allow the camera for this page,", "then reload."],
        hint: DESKTOP_HINT,
      };
    case "no-camera":
      return {
        title: "No camera found.",
        lines: ["Plug in the webcam,", "then reload."],
        hint: DESKTOP_HINT,
      };
    default:
      return null;
  }
}
