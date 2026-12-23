# Monkey Moves: Fitness Hub

Live-camera AR fitness hub for the TV (Messy Monkeys). Local git repo only, no remote.

## MESSY-19 (F-1): app shell, live-camera AR stage and hub routing

- Toolchain mirrors Fruit Splash: pnpm, Vite 8, Vitest 5, TypeScript 7, PixiJS 8.23.0, @mediapipe/tasks-vision 1.4.0, @pixi/sound 6.2.0.
- Shared `@webcam-games/mediapipe-assets` supplies the self-hosted WASM runtime and pose_landmarker_lite.task at `mediapipe/` (used by F-2). Nothing loads from a CDN; `@webcam-games/net` refuses cross-origin fetch/XHR.
- src/stage/layout.ts: 1920x1080 letterbox math, TV safe margins (action safe 96,54 / title safe 192,108), floor perspective (vanishing point 960,560; depth linear in y), camera-frame -> stage mapping for object-fit: cover with mirroring.
- src/stage/ar-stage.ts: letterboxed frame holding the mirrored, full-bleed <video> (scaleX(-1), object-fit: cover), a simulated living-room backdrop (inline SVG) when the webcam is skipped, and a transparent PixiJS canvas on top. Layers: ar, view, chrome. ?debug=1 draws safe margins, floor horizon and perspective track guides.
- src/camera.ts, src/boot.ts: getUserMedia with insecure / denied / no-camera banners pointing at https://fitness.azizhome.net and ?input=keyboard.
- src/hub/router.ts: hash router for #/, #/game/obstacle-course|hurdle-race|relay|kickball, #/leaderboard, not-found.
- src/hub/registry.ts: FitnessGameModule (id, title, status, mount(ctx), unmount()) and GameRegistry.
- src/hub/placeholder-games.ts: "coming soon" modules for the four games.
- src/hub/shell.ts: mounts/unmounts the view for the current route through the module lifecycle.
- src/hub/hub-view.ts: minimal placeholder hub picker, game, leaderboard, not-found, camera banner and debug status views.
- src/dev.ts: ?input=camera|keyboard|mouse, ?pose=fixture, ?game=..., ?scene=hub|calibrate|play|results, ?debug=1.

Not in F-1: pose tracker / foreground filter / calibration (F-2), audio / gesture nav / round flow (F-3), game mechanics.

## Commands

    pnpm install
    pnpm test
    pnpm build      # tsc && vite build -> dist/ (static, for Caddy at fitness.azizhome.net)
    pnpm dev        # port 5176
    pnpm preview    # serves dist/ on port 4176

## MESSY-20 (F-2): pose tracker v2, foreground filter, standing calibration

- src/tracking/types.ts: RawLandmark/StageLandmark, all 33 PoseIndex entries, RawPoseFrame, PoseDetector, poseMetrics (shoulder/hip/knee/ankle midpoints, torso and pose height).
- src/tracking/pose-landmarker.ts: self-hosted MediaPipe PoseLandmarker (GPU, CPU fallback), configurable numPoses (default 1), FakePoseDetector for tests.
- src/tracking/transform.ts: raw normalized -> mirrored 1920x1080 stage via normalizedLandmarkToStage, visibility and z preserved; inverse for fixture authoring.
- src/tracking/smooth.ts: time-based EMA per landmark with visibility gating (occluded landmarks hold their last valid position); KeyedPoseSmoother restarts on identity change.
- src/tracking/foreground.ts: selectForegroundPose(poses, zoneConfig, previousLock, nowMs) and stateful ForegroundFilter. Play-zone bounds, minimum torso/pose height, seated detection, seated background-bystander rejection, seated penalty when a larger standing pose exists, stickiness toward the locked player.
- src/tracking/calibration.ts: StandingCalibrator, 2000 ms hold-still inside the Designer's 1P box (690,236 540x744), resets on exit/dropout/movement, outputs frozen CalibrationBaseline { noseY, shoulderY, hipY, torsoHeight, centerX, ankleY|null, calibratedAtMs }.
- src/tracking/pipeline.ts: detector -> mapping -> foreground -> smoothing -> calibration.
- src/tracking/fixtures.ts: ?pose=fixture plays a 12 s loop: couch parent alone, then parent + toddler standing in the box, toddler steps out and back; one-frame parent spike for stickiness.
- src/tracking/debug-overlay.ts: with ?debug=1 or ?scene=calibrate, draws play zone, calibration box, skeletons (upper coral, lower blue, low-visibility grey), rejected bystander outline and progress ring in layers.ar. ?scene=calibrate hides the hub picker.

## MESSY-21 (F-3): shared audio, gesture navigation and round flow

- public/audio/: Designer's shared hub audio kit (bgm_hub_loop + 8 SFX, ogg/m4a) and manifest.json.
- src/audio/: unlock.ts, duck.ts, sources.ts, engine.ts ported from Fruit Splash; cues.ts maps standard cues (ui_confirm, ui_back, calibrated, countdown_tick, countdown_go, round_over, fit_points_tick, rank_up) to kit sounds, missing sounds are silent no-ops; director.ts is the shared facade (cue, music, holds, timed ducks, gesture unlock, M mute).
- src/tracking/gestures.ts: armsOut (both wrists wide at shoulder height, 600 ms hold) and handsUp (both wrists above nose, 800 ms hold), fire once per hold, 150 ms dropout grace; keyAction maps Enter/Space = confirm, P = pause, Escape/Backspace = exit.
- src/game/round-flow.ts: RoundFlow state machine calibrate -> countdown (3, 2, 1, GO!; 1000 ms steps, GO held 700 ms) -> play <-> paused -> round-over (750 ms input lockout). Dev ?scene=play starts in play, ?scene=results in round-over. Typed events: phase_changed, countdown_tick, calibrated, paused, resumed, round_ended, replay, exit.
- src/ui/round-chrome.ts: countdown disc, pause card, sound prompt ("Wave hands or press OK for sound"), mute badge in layers.chrome.
- Each visit to a game route creates a RoundFlow driven by the active pose's gestures and the keyboard. Placeholder games do not call endRound() yet.

## MESSY-22 (F-4): lateral lanes and duck/crouch detector

- src/tracking/lanes.ts: LaneDetector, laneCount 2 | 3, hip midpoint x with shoulder midpoint fallback, boundary margin 0.12 of a lane width + 120 ms hold (Jungle Dodge tunables), lane width 405 px, centre from CalibrationBaseline.centerX. Returns { lane, normalizedX, tracked, source }.
- src/tracking/crouch.ts: CrouchDetector comparing nose/shoulder drop against the calibrated standing heights, scaled by torsoHeight. Defaults enter 0.64 / exit 0.44 torso (Designer 0.78 / 0.85 of body height, body ~2.9 torsos), min hold 100 ms. Toddler assist preset. Returns { crouching, crouchRatio, tracked }.
- src/tracking/dodge.ts: DodgeController (pose) and KeyboardDodgeAdapter (ArrowLeft/A, ArrowRight/D, ArrowDown/S held), both producing DodgeState { lane, crouching, crouchRatio, normalizedX, tracked, source }; DodgeInput selects between them.
- Pure primitives only; not yet wired into the app or any game (OC-1 / RL-1 consume them).

## Jungle Dodge simulation (OC-1)

Headless only; renderer, HUD and audio are OC-2.

- src/games/jungle-dodge/tunables.json: verbatim copy of Designer jungle-dodge/gameplay-tunables.json (MESSY-28). tunables.ts parses and validates it (parseTunables, TUNABLES).
- rng.ts: seeded mulberry32 PRNG.
- obstacles.ts: obstacle kinds crouch_gate, low_barrier_1lane, low_barrier_2lane, split_gate_left_open, split_gate_right_open; safeLanes, splitSideOf.
- spawn.ts: planRound({ difficulty, seed }) plans the round timeline. Invariants: no all-lane non-crouch block, arrival gap >= max(cadence gap, min gap, toddler reachability budget), no crouch gate within 2.0 s of the previous, same action at most 3 in a row, nothing arriving after 60 s. checkReachability(plans, difficulty) verifies them.
- sim.ts: JungleDodgeSim with step(dtMs, dodgeState), state(), summary(), on(event). Events: obstacle_spawned, telegraph, obstacle_cleared, obstacle_hit, obstacle_graced, streak_milestone, round_over.

## Jungle Dodge AR renderer, HUD and audio (OC-2)

- Sprites: public/assets/jungle-dodge/, audio: public/audio/jungle-dodge/, self-hosted fonts: public/fonts/ (Baloo 2, Fredoka). All relative paths.
- GameModuleContext now also carries flow(), audio, pose(), difficulty and setDifficulty (wired in src/hub/shell.ts and src/main.ts). Difficulty: ?difficulty=toddler_easy|family_standard, otherwise the toggle choice saved in localStorage, default Toddler Easy.
- src/games/jungle-dodge/: projection.ts (Designer perspective), renderer.ts (layers.ar), hud.ts (layers.chrome), audio.ts (kit loading and event -> SFX mapping), module.ts (JungleDodgeModule, status ready, replaces the obstacle-course placeholder).
- The Play Again button replays by dispatching an Enter keydown, which the round flow already treats as confirm.

## Fit Points, Rank Ladder, Family Leaderboard and Monkey Moves hub art (F-8)

- src/progression/ranks.ts: Rookie 0, Rising Star 250, All-Star 750, Legend 1500. getRankForPoints, getRankProgress, didRankUp.
- src/progression/leaderboard.ts: LeaderboardStore, localStorage key monkey_moves_v1 (version 1), memory fallback, corrupt-data recovery, profiles (default Player 1-4, preset names, avatars P1-P4), recordRound(), standings(), topScoresForGame(), reset().
- src/ui/results-card.ts: shared ResultsCard for OC-3 and later games (used by Jungle Dodge since OC-3).
- src/hub/hub-home.ts, src/hub/leaderboardView.ts: Monkey Moves hub home, Family League leaderboard, "Who is playing?" picker.
- RoundFlow.replay() replaces the synthetic Enter key in Jungle Dodge.
- GameModuleContext.progression exposes the LeaderboardStore to games.

## Jungle Dodge Fit Points, rank-up, results and Family League (OC-3)

- src/games/jungle-dodge/round-recorder.ts: RoundRecorder records a completed round once through progression.recordRound (gameId "obstacle-course", meta cleanDodges / bestStreak / bonks). It only records when the simulation finished; reset() on a new round re-arms it. Aborted rounds and the dev ?scene=results entry never record.
- src/games/jungle-dodge/results-data.ts: maps the round summary and record result to shared ResultsCard data.
- The module shows the shared ResultsCard on round-over: Play Again, Family League (#/leaderboard), Back to Hub (#/). On rankedUp it plays sfx_rank_up and shows a RANK UP banner with the gold ring on the card.
- ResultsCard gained optional tertiary button and lifetimeTotal.
- Bonk X / leaf puff now centres on the player's lane on the Action Line.

## Jump and run-in-place cadence motion primitives (F-5)

Pure detectors in src/motion/, not yet wired into a game.

- jump.ts: JumpDetector. Hip midpoint lift from the standing baseline, normalized by torsoHeight, with shoulder midpoint fallback; ankles are an optional assist only (never required). Upward velocity over a short window can also trigger. Designer bouncy-hurdles jump_detection ratios are fractions of standing body height and are converted to torso heights (* 2.9, as for crouch): hip lift 0.038 (toddler_easy, Designer's toddler_low) / 0.065 (family_standard); ankle lift 0.025 / 0.045; upward velocity 0.28 / 0.42 body heights per second; hold 80 / 110 ms; cooldown 320 ms. Engineering defaults: landing below 50% of the hip lift threshold, velocity trigger needs 50% of the lift threshold, 300 ms dropout grace.
- run-cadence.ts: RunCadenceDetector. Alternating left/right knee lift difference; hip (then shoulder) vertical bounce fallback when knees are hidden. Bouncy Hurdles tunables have no cadence section, so knee swing amplitudes (0.035 / 0.055 of body height) and minimum cadences (1.2 / 2.0 steps/s) come from pass-the-banana cadence_and_lunge_thresholds. Engineering defaults: full speed at 3.0 / 4.0 steps/s, 1500 ms window, idle after 600 ms, EMA 150 ms, decay tau 450 ms, 300 ms dropout hold, minimum 120 ms between steps.
- hurdle-input.ts: HurdleInput merges pose and keyboard like DodgeInput. Space/ArrowUp jump, ArrowRight/W run while held, R toggles auto-run.

## Bouncy Hurdles core simulation and track (HR-1)

Headless only, in src/games/bouncy-hurdles/ (tunables.ts, track.ts, sim.ts). Not yet wired into a game module.

- tunables.json is the Designer's bouncy-hurdles/gameplay-tunables.json, copied unchanged. toddler_easy maps to the Designer's "toddler_low".
- Distances are in approach units (1 unit = far edge to Jump Line), converted with perspective depth. 1 unit = 10 m for distanceMeters.
- track.ts: buildTrack(seed, difficulty) places 10 hurdles, gold at #5 and #9, spacing = Designer spacing +/-6%, never below jump arc + landing recovery + stride buffer.
- sim.ts: BouncyHurdlesSim with a per-runner RunnerState (HR-3 can step a second runner on the same track). Speed follows input.speed01 with smoothing; clean clear gives a 1.15x burst for 0.6 s; a missed hurdle is knocked over once, 0.72x pace for 850 ms, 900 ms grace, streak reset, race never ends. Toddler Easy keeps a 0.35 cruise floor when not running.
- Engineering defaults: jump arc 0.7 s toddler / 0.6 s family, landing recovery 0.15 s, stride buffer 0.3 s, jump buffer 0.25 s, speed tau 0.25 s, timeout at 3x target race duration, cruise floor 0.35 / 0.
- The Designer specifies no score, stars, medals, booster pads or collectibles; score = 10 per standard clear + 25 per gold clear.

## Bouncy Hurdles 1P AR renderer, HUD, audio and module (HR-2)

- Art in public/assets/bouncy-hurdles/, audio in public/audio/bouncy-hurdles/ (Designer's kit, relative paths only).
- projection.ts: gap-to-y mapping (gap 1 = far edge y 640, gap 0 = Jump Line y 950), perspective scale, back-to-front sort.
- renderer.ts: 1P track, Jump Line, hurdles (standard / gold / knocked), finish tape, JUMP! cue, hop / knock FX, finish celebration.
- hud.ts: Back, timer, N / 10, streak, score, speed bar, difficulty toggle, temporary race summary with Play Again and Back to Hub (HR-4 wires the shared ResultsCard).
- audio.ts: kit manifest uses "tracks"; ids prefixed bouncy-hurdles/.
- module.ts: BouncyHurdlesModule replaces the hurdle-race placeholder (status ready).

## 2-player lane-locked pose tracking and dual calibration (F-6)

- The camera landmarker now requests numPoses 2. The 1P pipeline and ctx.pose() are unchanged.
- src/pose/two-player-tracker.ts: TwoPlayerSlotTracker.update(poses, tMs) returns { p1, p2, slots, candidates }. F-2 foreground filters apply; seated bystanders are dropped while anyone stands. Left half = P1, right half = P2, with a +/-100 px centre deadzone and nearest-neighbour stickiness. Each slot holds its last pose for 600 ms after dropout and has its own smoother.
- src/pose/dual-calibrator.ts: DualStandingCalibrator runs two StandingCalibrators in the Designer's 2P zones (P1 x 400..900, P2 x 1020..1520) and returns { p1, p2, p1Progress01, p2Progress01, bothReady }.
- ctx.poses() returns { p1, p2 }.
- ?pose=fixture2p: tall player left, toddler right, seated couch bystander in the middle; P2 steps out for 400 ms at 12 s.

## Bouncy Hurdles 2P split-screen race mode (HR-3)

- sim2p.ts: BouncyHurdles2PSim steps two independent RunnerStates (p1, p2) on one seeded 10-hurdle track by reusing HR-1 stepRunner (no duplicated physics). The race ends when both cross the finish tape, or 6 s after the first finisher (POST_WINNER_GRACE_S). Each player's Fit Points include the +20 two_player_team_bonus. Events are tagged with player p1/p2; summary() returns BouncyHurdles2PSummary (p1, p2, winner p1/p2/tie, bothFinished, raceTimeSec).
- Mode: 1P SOLO / 2P RACE toggle on the calibration/countdown screen, ?players=2 / ?players=1 URL override, choice remembered in localStorage.
- 2P calibration runs DualStandingCalibrator on ctx.poses() with left (P1) and right (P2) boxes and progress rings, and leaves calibration once both are ready. ?pose=fixture2p exercises this.
- 2P keyboard: P1 W / Space, P2 ArrowUp / Right Shift / Enter; both runners auto-run.
- renderer2p.ts / hud2p.ts: side-by-side lanes on ar_track_2p, independent hurdles, cues and callouts, P1 N/10 / P2 N/10 pills, and a temporary 2P finish panel (times, clears, streaks, FP, winner/tie). progression.recordRound and the shared ResultsCard are left for HR-4.
- Debug: window.__bouncyHurdles2P.

## Bouncy Hurdles Fit Points, rank-up, Family League and 2P HUD polish (HR-4)

- round-recorder.ts: HurdlesRoundRecorder records a finished race exactly once at round-over (mirrors OC-3). Aborted races (Back before the finish) and ?scene=results never record; a new race (replay) resets the guard.
- 1P records the active player. 2P records P1 for the active player and P2 for the next profile in the list (wrapping), both with the +20 FP 2P bonus already in their summaries.
- The temporary HR-2 / HR-3 results overlays are replaced by the shared ResultsCard (NEW BEST, +N FP, lifetime total, rank progress, rank-up caption and gold ring, sfx_rank_up). 2P adds a winner banner with a compact P1 vs P2 strip above the card. Buttons: PLAY AGAIN (flow.replay), FAMILY LEAGUE (#/leaderboard), BACK TO HUB.
- The 2P HUD now shows the Back button and the shared race timer during calibration, countdown and play.

## Pass the Banana relay simulation and baton handoff rules (RL-1)

- tunables.json: copy of Designer's pass-the-banana gameplay-tunables.json; tunables.ts exposes typed TUNABLES plus ENGINEERING defaults (hand-touch distance 0.6 torso, perfect window 1.5 s, approaching-handoff at 80% of a leg, final stretch at 75%).
- handoff.ts: HandoffDetector. The incoming runner grabs the banana by hand touch with the outgoing runner in the centre exchange zone (wrist distance / average torso height), stepping into the zone for step_in_dwell_s, or waving (raised wrist + sideways swing). Keyboard pass (Space / Enter) and the 6.5 s auto-assist guarantee the relay never stalls. Tiers: perfect <= 1.5 s, good <= 3 s (smooth window), assisted after that or auto-assist.
- sim.ts: PassTheBananaSim state machine leg -> handoff -> leg -> ... -> finished. One leg per player (100 m); a solo player runs two legs with a self hand-off. Only the active runner's cadence drives the leg; speed = floor creep + (max - floor) * speed01, with a burst after perfect/good handoffs (lunge-pad sprint multiplier, full / half). The relay timer pauses during handoffs. Events: leg_started, approaching_handoff, handoff_ready, handoff_completed (tier, trigger), final_stretch, relay_finished. summary() returns PassTheBananaSummary with Designer's team Fit Points formula.
- Not in RL-1: lane barriers and lunge pads are not simulated (their Fit Points terms are 0); 3-4 player pose handoffs rely on step-in/wave of the incoming slot only when mapped to p1/p2 poses, otherwise keyboard/auto-assist. Rendering, HUD and audio are RL-2; Family League wiring is RL-3.
