# Sled Surfers webcam prototype (internal working title, MESSY-18)

Endless downhill run in an ice chute. Steer left and right by tilting your arms
(wrist-to-wrist angle on the mirrored webcam image), dodge obstacles, collect
coins and gems. Distance is the score. Local repo, no remote.

"Sled Surfers" is CrazyLabs' trademark. It is used only as an internal working
title, with a PROTOTYPE tag. Rename before anything public.

## Run

```sh
pnpm install
pnpm test
pnpm run build
pnpm dev        # http://localhost:5174/  (allowed host: webcam2.azizhome.net)
```

## Dev modes (dev server only, no camera needed)

- `?input=keyboard`: arrows steer, Space or Enter starts, pauses and resumes.
- `?pose=fixture`: a scripted skeleton drives the pose input. It holds arms out
  (which starts the run), tilts right, tilts left, levels, then raises hands (pause).
- `?autostart=1` or `?scene=play`: skip the title.

## Code map

- `src/game/config.ts`: every tunable threshold (steering zones, timings, speeds, spawning).
- `src/game/`: pure logic: steering, gestures, flow state machine, projection, rider,
  speed, seeded spawner, collision against manifest hitboxes, score, simulation.
- `src/tracking/`, `camera.ts`, `layout.ts`, `stage.ts`: reused from Messy Monkeys. Same-origin fetch/XHR guard comes from `@webcam-games/net`.
- `src/render/`: Pixi ground, world billboards, rider.
- `src/ui/`: HUD in atomic design (atoms, molecules, organisms, overlays).
- `public/art/sled/`: Designer's kit. `public/fonts/`: self-hosted fonts. WASM and model come from `@webcam-games/mediapipe-assets` and are served at `/mediapipe/`.
