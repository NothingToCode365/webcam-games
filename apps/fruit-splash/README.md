# Fruit Splash

Toddler-friendly webcam hand-slicing TV game (Messy Monkeys picture-book style). Local git repo only, no remote.

## MESSY-46 (FS-1): scaffold, stage, camera, dev harness

- Toolchain mirrors Sled Surfers: pnpm, Vite 8, Vitest 5, TypeScript 7, PixiJS 8.23.0, @mediapipe/tasks-vision 1.4.0, @pixi/sound 6.2.0.
- Shared `@webcam-games/mediapipe-assets` supplies the WASM runtime and `pose_landmarker_lite.task` at `mediapipe/`; nothing loads from a CDN. `@webcam-games/net` refuses cross-origin fetch/XHR.
- `src/layout.ts`: pure 1920x1080 letterbox math (scale, offsets, screen/stage conversion).
- `src/stage.ts`: PixiJS Application filling the window, root container scaled and centred.
- `src/camera.ts`, `src/boot.ts`: getUserMedia with insecure / denied / no-camera states and banner text.
- `src/dev.ts`: `?input=camera|mouse|keyboard`, `?pose=fixture`, `?scene=title|toddler|arcade|roundover`, `?debug=1`.
- `src/input/mouse.ts`: pointer -> logical stage coordinates, press state.
- `src/audio/`: unlock state (gesture, "press OK for sound"), M mute, generic duck mixer, manifest reader, Web Audio engine on @pixi/sound. No sounds shipped yet (FS-4 adds the kit).
- `src/main.ts` + `src/ui/placeholder.ts`: placeholder 1920x1080 frame with status.

Not in FS-1: pose slice tracker (FS-2), fruit physics (FS-3), gameplay/modes (FS-4+).

## Commands

    pnpm install
    pnpm test
    pnpm build      # tsc && vite build -> dist/ (static, for Caddy at fruit.azizhome.net)
    pnpm dev        # port 5175
    pnpm preview    # serves dist/ on port 4175

## MESSY-47 (FS-2): 4-hand pose slice tracker + teleport guard

- `public-tunables/gameplay-tunables.json`: copy of the Designer's tunables; `src/tracking/config.ts` reads `hand_tracking` from it.
- `src/tracking/types.ts`: landmarks, `MultiPoseDetector`, hand ids, `HandFrame`, `SliceSegment`.
- `src/tracking/pose-landmarker.ts`: MediaPipe PoseLandmarker, `numPoses: 2`, self-hosted model/WASM, GPU then CPU; `FakeMultiPoseDetector` for tests.
- `src/tracking/mirror.ts`: raw x -> `1 - x`, then to 1920x1080 stage pixels.
- `src/tracking/slots.ts`: persistent Player 0/1 slots by nearest torso centroid, left-to-right on first appearance, 2.5 s memory for re-entry.
- `src/tracking/smooth.ts`: time-based EMA, tau 25 ms.
- `src/tracking/hands.ts`: index/wrist blend, velocity, gating (arcade 320, toddler 210 px/s), teleport guard (450 px), `SliceTracker`.
- `src/tracking/trail.ts`: 260 ms rolling trail buffer and tapered outline.
- `src/tracking/fixtures.ts`: deterministic two-player swipe fixture for `?pose=fixture`.
- `src/tracking/input-bridge.ts`: camera / fixture / mouse -> one `HandFrame`.
- `src/ui/trails.ts`: debug trails, cursors, velocity labels (`?debug=1`, `?input=mouse`, `?pose=fixture`).

## MESSY-48 (FS-3): parabolic fruit physics, swept slice collision, spawner

Headless simulation only; rendering, screens and audio come in FS-4/FS-5.

- `src/game/tunables.ts`: validated Designer tunables (stage, physics, fruits, modes) and per-entity base radii.
- `src/game/rng.ts`: seeded mulberry32 PRNG.
- `src/game/collision.ts`: swept segment-vs-circle test, effective radius = fruit + 26 + 78, slice angle.
- `src/game/physics.ts`: apex-hang gravity, rotation, sliced halves (split impulse, spin, fade from y 960).
- `src/game/spawn.ts`: launch planning with inward edge launches and safe-margin clamp, weighted fruit choice, wave contents (starfruit, boot rules), wave delay with late-round ramp.
- `src/game/sim.ts`: `FruitSplashSim.step(dtMs, handFrame)` returns typed events.

## MESSY-49 (FS-4): Title screen + Toddler Endless playable slice

- `public/assets/`, `public/audio/`, `public/fonts/`: Designer's PNG pack, web audio kit, self-hosted Baloo 2 / Fredoka / Nunito.
- `src/render/assets.ts`: PixiJS Assets preload. `orchard.ts`, `fruits.ts`, `effects.ts`: backdrop, fruits/halves/starfruit glow, splashes, trails and star cursors.
- `src/ui/title.ts`, `wave-hold.ts`, `toddler-hud.ts`, `theme.ts`.
- `src/audio/director.ts`: sim events -> SFX, BGM switching, frenzy duck (-2.5 dB).
- Scenes: `?scene=title`, `?scene=toddler` (with `?input=mouse` or `?pose=fixture`). 60s Arcade card is a "COMING SOON" stub until FS-5.
