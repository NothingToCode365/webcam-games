import { describe, expect, it } from "vitest";
import { installSameOriginGuard, isSameOrigin } from "@webcam-games/net";

describe("same-origin requests", () => {
  const origin = "https://webcam.azizhome.net";

  it("allows the local model and wasm, and blocks other hosts", () => {
    expect(isSameOrigin("/mediapipe/pose_landmarker_lite.task", origin)).toBe(true);
    expect(isSameOrigin(`${origin}/mediapipe/vision_wasm_internal.wasm`, origin)).toBe(true);
    expect(isSameOrigin("https://odml.pa.googleapis.com/v1/log", origin)).toBe(false);
    expect(isSameOrigin("https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision/wasm", origin)).toBe(false);
  });

  it("rejects a cross-origin fetch before it is sent", async () => {
    const calls: string[] = [];
    const original = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      calls.push(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
      return new Response("ok");
    }) as typeof fetch;
    try {
      installSameOriginGuard(origin);
      await expect(fetch("https://odml.pa.googleapis.com/v1/log", { method: "POST" })).rejects.toThrow(
        /Blocked cross-origin request/,
      );
      expect(calls).toEqual([]);
      const allowed = await fetch(`${origin}/mediapipe/pose_landmarker_lite.task`);
      expect(allowed.ok).toBe(true);
      expect(calls).toEqual([`${origin}/mediapipe/pose_landmarker_lite.task`]);
    } finally {
      globalThis.fetch = original;
    }
  });
});
