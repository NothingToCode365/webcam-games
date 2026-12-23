# Messy Monkeys

Stage 1: a full-window 16:9 zoo enclosure, a hidden webcam, and on-device pose tracking. The debug skeleton is the only thing drawn from the body. Later stages add the paper-doll zookeeper and the fruit mess.

The camera stays in the browser. Pose inference uses MediaPipe's Pose Landmarker (33 landmarks) compiled to WASM, with the model and WASM files served from this repo. Nothing is uploaded.

## Run

```sh
pnpm install
pnpm test
pnpm run build
pnpm dev
```

`pnpm dev` listens on `0.0.0.0:5173` (Vite 8). `webcam.azizhome.net` is an allowed host, so the Mac mini can be opened at that name. On the machine itself: [http://localhost:5173/](http://localhost:5173/).

Add `?debug=1` to draw the skeleton. Any other value, or no flag, leaves the overlay off. Vite's devtools button can show in a corner while `pnpm dev` is running. It is not part of the game, and `pnpm run build` does not include it.

```
http://localhost:5173/?debug=1
```

If the camera is denied or missing, the page stays on the enclosure: a pale glass-green stage, no error screen and no settings. The webcam element is kept at opacity 0 and is never drawn into the Pixi scene.

## Model and WASM

Both live in `packages/mediapipe-assets/mediapipe/` and are copied into `dist/mediapipe/` by the build. Paths the page requests:

- `/mediapipe/vision_wasm_internal.js`
- `/mediapipe/vision_wasm_internal.wasm`
- `/mediapipe/pose_landmarker_lite.task`

The WASM pair was copied out of the installed `@mediapipe/tasks-vision@1.4.0` package (`node_modules/@mediapipe/tasks-vision/wasm/`). Those are the loader and binary that package's `PoseLandmarker.createFromOptions` expects. They were not fetched from a CDN at runtime.

The model is MediaPipe's **pose landmarker lite, float16** (33 landmarks, not Holistic). It was downloaded on 2026-12-14 from:

https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task

sha256 `59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a`

Lite is the real-time variant, so a Mac mini can keep a steady frame rate at couch distance. The landmarker is created with the GPU delegate and falls back to CPU if that init throws.

MediaPipe's runtime also queues a usage POST to `odml.pa.googleapis.com`. The page installs a same-origin guard before tracking starts, so that request (and any other cross-origin `fetch` or XHR) is rejected in the page and is not sent.

## Smoothing

Landmarks go through a time-based exponential moving average with time constant **τ = 50 ms**. x is mirrored (`1 - x`) before smoothing, so the child's right hand lands on screen-right. y is not flipped.

The Vitest fixture is synthetic, at **30 fps** (one sample every `1000/30` ms):

- **Jitter threshold: 0.02 RMS** in normalized image units. A still landmark at 0.5 is disturbed by Gaussian noise with σ = 0.03 (mulberry32 seed 7). RMS is taken over frames 40–239. On that fixture the unsmoothed noise is about 0.031 RMS, so the bound only passes if the filter actually settles the point.
- **Lag: N = 4 frames.** After holding 0.2 for 60 frames, a step to 0.7 (size 0.5) must land within 0.05, which is 10% of the step, by the fourth frame.

No body (null, an empty pose, no visible torso, or a detector that throws) yields a null skeleton and does not throw.

## Manual check

On the Mac mini, open `/?debug=1`, allow the camera, and stand at couch distance.

- The skeleton should follow the person at a steady frame rate.
- After the model and WASM have loaded from this origin, the network panel should show no further requests. Camera pixels never leave the browser.

This environment has no webcam, so that check was not run against a person. What was checked here: unit tests; `pnpm run build`; the dev server bound to `0.0.0.0:5173`; a headless Chrome load. With the camera unavailable the stage is the plain enclosure and the model is not requested. With Chrome's fake camera the pose graph starts, the hidden video stays at opacity 0, and the lite model plus both WASM files load from `/mediapipe/` only. Over the following minute the page made no request to another host.

## Tests

```sh
pnpm test
```

Vitest runs `src/**/*.test.ts` in Node, with fakes and synthetic landmarks. No webcam and no GPU.

| File | What it locks |
| --- | --- |
| `src/tracking/smooth.test.ts` | Jitter under 0.02 RMS and lag within 4 frames |
| `src/tracking/mirror.test.ts` | Raised right wrist maps to screen-right |
| `src/tracking/tracker.test.ts` | Missing body yields null and does not throw |
| `src/boot.test.ts` | Denied or unavailable camera resolves to zoo-only |
| `src/layout.test.ts` | The stage is the largest 16:9 fit |
| `src/debug.test.ts` | Skeleton overlay only for `?debug=1` |
| `src/network.test.ts` | Model URLs stay on the page origin; a cross-origin fetch is not sent |

## Stage 2: Sponge Buddy paper doll

TV testing showed the single sponge flickering between hands, so the
zookeeper with one held sponge was replaced by the Designer's "Sponge Buddy":
a sponge character whose two hands are identical sponge mitts. Both mitts
always wipe, so no hand is ever chosen.

The doll is drawn from `public/art/sponge/` (`manifest.json` plus the
`sp_*.png` files), served from this origin. The zookeeper art stays only in
the design folder, not in the repo's `public/`.

- `src/game/doll.ts`: pure `landmarksToPose()`. Limbs use the manifest
  convention (radians, 0 = pointing down, clockwise positive). One uniform
  scale comes from the shoulder span, never below 60% of the stage height in
  doll height. `fitDollToStage()` shifts (or, only if needed, shrinks) the
  doll so no part, including both mitts, leaves the 8 px stage margin.
- `src/game/doll-controller.ts`: holds the last pose when the tracker returns
  no body.
- `src/game/wipe.ts`: pure `mittWipeCircles(pose)` returns each mitt's wipe
  circle (center and radius) in stage pixels, using that mitt's rotation,
  mirroring and the doll scale. MESSY-12 uses it for wiping.
- `src/art/manifest.ts`: pure manifest validation, including render alphas
  and `sp_mitt.wipe_center` / `wipe_radius`.
- `src/art/dollView.ts`: thin Pixi adapter. Alpha is applied per group with
  an `AlphaFilter`, so overlaps do not darken: torso, head and arms at 0.65
  as one group, both mitts at 0.9 as one group. The happy face is 1.0 and is
  drawn above the body group and below the mitts. The screen-left arm and
  mitt use `scale.x = -1`.

Dev only: `/?pose=fixture` drives the doll from a fixed skeleton without a
camera. It is ignored in production builds.
