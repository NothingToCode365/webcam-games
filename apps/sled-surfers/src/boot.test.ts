import { describe, expect, it } from "vitest";
import { cameraBannerText, resolveBootMode, type CameraResult, type CameraSource } from "./boot.ts";

function source(result: CameraResult, calls = { n: 0 }): CameraSource & { calls: { n: number } } {
  return { calls, request: async () => { calls.n++; return result; } };
}

const secure = { isSecureContext: true, hasMediaDevices: true };

describe("resolveBootMode", () => {
  it("tracks when the camera starts", async () => {
    expect(await resolveBootMode(source("granted"), secure)).toBe("tracking");
  });
  it("reports an insecure context without asking for the camera", async () => {
    const s = source("granted");
    expect(await resolveBootMode(s, { isSecureContext: false, hasMediaDevices: false })).toBe("insecure");
    expect(await resolveBootMode(source("granted"), { isSecureContext: true, hasMediaDevices: false })).toBe("insecure");
    expect(s.calls.n).toBe(0);
  });
  it("tells denied or failed apart from no camera", async () => {
    expect(await resolveBootMode(source("denied"), secure)).toBe("denied");
    expect(await resolveBootMode(source("failed"), secure)).toBe("denied");
    expect(await resolveBootMode(source("no-camera"), secure)).toBe("no-camera");
  });
  it("treats a thrown request as denied or failed", async () => {
    expect(await resolveBootMode({ request: async () => { throw new Error("x"); } }, secure)).toBe("denied");
  });
});

describe("cameraBannerText", () => {
  it("has a kid-readable message per problem and none while tracking", () => {
    expect(cameraBannerText("tracking")).toBeNull();
    expect(cameraBannerText("dev")).toBeNull();
    expect(cameraBannerText("insecure")).toContain("https://webcam2.azizhome.net");
    expect(cameraBannerText("denied")).toMatch(/camera/i);
    expect(cameraBannerText("no-camera")).toMatch(/no camera/i);
  });
});
