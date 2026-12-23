import { describe, expect, it } from "vitest";
import { resolveBootMode, type CameraSource } from "./boot.ts";

describe("boot", () => {
  it("resolves to zoo-only when the camera is denied", async () => {
    const camera: CameraSource = {
      async request() {
        throw new Error("NotAllowedError");
      },
    };
    await expect(resolveBootMode(camera)).resolves.toBe("zoo-only");
  });

  it("resolves to zoo-only when the camera is unavailable", async () => {
    const camera: CameraSource = {
      async request() {
        return false;
      },
    };
    await expect(resolveBootMode(camera)).resolves.toBe("zoo-only");
  });

  it("resolves to tracking when the camera is granted", async () => {
    const camera: CameraSource = {
      async request() {
        return true;
      },
    };
    await expect(resolveBootMode(camera)).resolves.toBe("tracking");
  });
});
