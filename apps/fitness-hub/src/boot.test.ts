import { describe, expect, it } from "vitest";
import { cameraBanner, resolveBootMode, type CameraResult, type CameraSource } from "./boot.ts";
import { isSameOrigin } from "@webcam-games/net";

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
  it("treats a thrown request as denied", async () => {
    expect(await resolveBootMode({ request: async () => { throw new Error("x"); } }, secure)).toBe("denied");
  });
});

describe("cameraBanner", () => {
  it("shows nothing while tracking or in dev input modes", () => {
    expect(cameraBanner("tracking")).toBeNull();
    expect(cameraBanner("dev")).toBeNull();
  });
  it("points an insecure page at fitness.azizhome.net", () => {
    const b = cameraBanner("insecure");
    expect(b?.title).toMatch(/secure/i);
    expect(b?.lines.join(" ")).toContain("https://fitness.azizhome.net");
  });
  it("has a distinct message for blocked and missing cameras", () => {
    expect(cameraBanner("denied")?.title).toMatch(/blocked/i);
    expect(cameraBanner("no-camera")?.title).toMatch(/no camera/i);
  });
  it("offers keyboard input as a fallback", () => {
    for (const m of ["insecure", "denied", "no-camera"] as const) {
      expect(cameraBanner(m)?.hint).toContain("?input=keyboard");
    }
  });
});

describe("same-origin guard", () => {
  it("allows same-origin and relative URLs, refuses others", () => {
    const o = "https://fitness.azizhome.net";
    expect(isSameOrigin("./mediapipe/pose_landmarker_lite.task", o)).toBe(true);
    expect(isSameOrigin("https://fitness.azizhome.net/assets/x.js", o)).toBe(true);
    expect(isSameOrigin("https://cdn.jsdelivr.net/npm/x", o)).toBe(false);
    expect(isSameOrigin("https://odml.pa.googleapis.com/v1/log", o)).toBe(false);
  });
});
