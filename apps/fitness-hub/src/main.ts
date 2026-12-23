import audioManifest from "../public/audio/manifest.json" with { type: "json" };
import { AudioDirector } from "./audio/director.ts";
import { PixiSoundEngine } from "./audio/engine.ts";
import { readManifest } from "./audio/sources.ts";
import { RoundFlow, type RoundEvent } from "./game/round-flow.ts";
import { GestureDetector, keyAction } from "./tracking/gestures.ts";
import { RoundChrome } from "./ui/round-chrome.ts";
import { cameraBanner, resolveBootMode, type BootMode } from "./boot.ts";
import { BrowserCamera } from "./camera.ts";
import { devOptions, initialRouteOverride, skipsCamera } from "./dev.ts";
import { CameraBannerView, StatusPanel } from "./hub/hub-view.ts";
import { registerPlaceholderGames } from "./hub/placeholder-games.ts";
import { JungleDodgeModule, DIFFICULTY_STORAGE_KEY } from "./games/jungle-dodge/module.ts";
import { BouncyHurdlesModule } from "./games/bouncy-hurdles/module.ts";
import { PassTheBananaModule } from "./games/pass-the-banana/module.ts";
import { CoconutKickModule } from "./games/coconut-kick/module.ts";
import { LeaderboardStore } from "./progression/leaderboard.ts";
import { isDifficulty, type Difficulty } from "./games/jungle-dodge/tunables.ts";
import { GameRegistry } from "./hub/registry.ts";
import { Router, routeToHash, windowHashHost } from "./hub/router.ts";
import { HubShell } from "./hub/shell.ts";
import { installSameOriginGuard } from "@webcam-games/net";
import { mountArStage } from "./stage/ar-stage.ts";
import { PoseDebugOverlay } from "./tracking/debug-overlay.ts";
import { Fixture2pPoseDetector, FixturePoseDetector } from "./tracking/fixtures.ts";
import { PosePipeline, type TrackedFrame } from "./tracking/pipeline.ts";
import { LocalPoseDetector } from "./tracking/pose-landmarker.ts";
import type { PoseDetector } from "./tracking/types.ts";

installSameOriginGuard(window.location.origin);

async function main(): Promise<void> {
  const dev = devOptions(window.location.search);
  const stageEl = document.querySelector<HTMLElement>("#stage");
  const frame = document.querySelector<HTMLElement>("#frame");
  const video = document.querySelector<HTMLVideoElement>("#camera");
  const simRoom = document.querySelector<HTMLElement>("#sim-room");
  const overlay = document.querySelector<HTMLElement>("#overlay");
  if (!stageEl || !frame || !video || !simRoom || !overlay) throw new Error("missing stage elements");

  const stage = await mountArStage({ stage: stageEl, frame, video, simRoom, overlay });

  // Camera: skipped entirely for keyboard/mouse/fixture input; show the simulated room instead.
  let bootMode: BootMode = "dev";
  if (skipsCamera(dev)) {
    stage.setSimulatedRoom(true);
  } else {
    bootMode = await resolveBootMode(new BrowserCamera(video), {
      isSecureContext: window.isSecureContext,
      hasMediaDevices: !!navigator.mediaDevices?.getUserMedia,
    });
    // No live feed: keep the stage readable with the simulated room behind the banner.
    stage.setSimulatedRoom(bootMode !== "tracking");
  }

  const banner = cameraBanner(bootMode);
  if (banner) stage.layers.chrome.addChild(new CameraBannerView(banner).view);

  const status = new StatusPanel();
  status.view.visible = dev.debug;
  stage.layers.chrome.addChild(status.view);
  stage.setGuides(dev.debug);

  // Pose pipeline (F-2)
  let detector: PoseDetector | null = null;
  let detectorName = "none";
  if (dev.fixture2p) {
    detector = new Fixture2pPoseDetector();
    detectorName = "fixture2p";
  } else if (dev.fixture) {
    detector = new FixturePoseDetector("couch-toddler");
    detectorName = "fixture";
  } else if (bootMode === "tracking") {
    try {
      const d = await LocalPoseDetector.create(video, { numPoses: 2 });
      detector = d;
      detectorName = "mediapipe-" + d.delegate.toLowerCase();
    } catch (e) {
      console.error("POSE_INIT_ERROR", e);
    }
  }
  const pipeline = detector ? new PosePipeline(detector) : null;
  const showPoseDebug = !!pipeline && (dev.debug || dev.scene === "calibrate");
  const poseOverlay = new PoseDebugOverlay();
  poseOverlay.view.visible = showPoseDebug;
  stage.layers.ar.addChild(poseOverlay.view);
  let lastTracked: TrackedFrame | null = null;

  // Audio (F-3): shared engine, Designer's hub kit, unlock on first gesture, M mutes.
  const audio = new AudioDirector(new PixiSoundEngine());
  void audio.engine.load(readManifest(audioManifest)).then(() => audio.music("bgm_hub_loop"));
  const unlockGesture = (): void => audio.gesture();
  window.addEventListener("keydown", unlockGesture);
  window.addEventListener("pointerdown", unlockGesture);

  const chrome = new RoundChrome();
  stage.layers.chrome.addChild(chrome.view);

  // Round flow (F-3): one flow per visit to a game route.
  let flow: RoundFlow | null = null;
  const gestures = new GestureDetector();
  const pendingKeys = { confirm: false, pause: false, exit: false };
  const flowEvents: RoundEvent[] = [];

  const handleFlowEvents = (events: RoundEvent[]): void => {
    for (const e of events) {
      flowEvents.push(e);
      if (flowEvents.length > 100) flowEvents.shift();
      switch (e.type) {
        case "countdown_tick":
          audio.cue("countdown_tick", { step: e.step });
          break;
        case "calibrated":
          audio.cue("calibrated");
          break;
        case "paused":
          audio.cue("ui_back");
          audio.holdDuck("pause", -8, { lowpassHz: 1200 });
          break;
        case "resumed":
          audio.releaseDuck("pause");
          break;
        case "round_ended":
          audio.cue("round_over");
          audio.holdDuck("round-over", -6);
          break;
        case "replay":
          audio.releaseDuck("round-over");
          audio.cue("ui_confirm");
          break;
        case "exit":
          audio.releaseDuck("pause");
          audio.releaseDuck("round-over");
          audio.cue("ui_back");
          router.navigate({ kind: "hub" });
          break;
        case "phase_changed":
          if (e.to === "play" && e.from === "countdown") audio.cue("countdown_go");
          break;
      }
    }
  };

  // Hub
  const progression = new LeaderboardStore();
  const registry = registerPlaceholderGames(new GameRegistry());
  registry.replace(new JungleDodgeModule());
  registry.replace(new BouncyHurdlesModule());
  registry.replace(new PassTheBananaModule());
  registry.replace(new CoconutKickModule());

  let difficulty: Difficulty = "toddler_easy";
  try {
    const q = new URLSearchParams(window.location.search).get("difficulty");
    const stored = localStorage.getItem(DIFFICULTY_STORAGE_KEY);
    if (isDifficulty(stored)) difficulty = stored;
    if (isDifficulty(q)) difficulty = q;
  } catch {
    // ignore
  }
  const router = new Router(windowHashHost(window));
  const shell = new HubShell({
    layers: stage.layers,
    registry,
    input: dev.input,
    scene: dev.scene,
    debug: dev.debug,
    navigate: (r) => router.navigate(r),
    flow: () => flow,
    audio,
    pose: () => lastTracked?.active ?? null,
    poses: () => ({ p1: lastTracked?.twoPlayer.p1 ?? null, p2: lastTracked?.twoPlayer.p2 ?? null }),
    getDifficulty: () => difficulty,
    setDifficulty: (d) => { difficulty = d; },
    progression,
  });

  const refreshStatus = (): void => {
    const l = stage.layout;
    const r = router.route;
    const t = lastTracked;
    status.set([
      "route " + routeToHash(r) + (r.kind === "not-found" ? " (not found)" : ""),
      "input " + dev.input + (dev.fixture ? " (fixture)" : "") + "  camera " + bootMode,
      "scene " + (dev.scene ?? "-") + "  pose " + detectorName,
      "stage scale " + l.scale.toFixed(3) + "  frame " + Math.round(l.width) + "x" + Math.round(l.height),
      "video " + video.videoWidth + "x" + video.videoHeight + (t ? "  poses " + t.poses.length + "  active " + (t.foreground.index ?? "none") : ""),
    ]);
  };

  router.onChange((route) => {
    if (route.kind === "game") {
      flow = new RoundFlow({ scene: dev.scene });
      gestures.reset();
      audio.releaseDuck("pause");
      audio.releaseDuck("round-over");
    } else {
      flow = null;
    }
    void shell.show(route).then(refreshStatus);
  });

  const override = initialRouteOverride(dev);
  if (override) {
    // Deep link: put the canonical hash in the URL without adding history, then show it.
    history.replaceState(null, "", window.location.search + routeToHash(override));
    router.replace(override);
  }
  router.start();

  // Keyboard: in a game, Enter/Space = confirm, P = pause, Escape = exit (handled by the round flow).
  // Outside a game, Escape / Backspace returns to the hub.
  window.addEventListener("keydown", (e) => {
    if (audio.key(e.key)) return;
    const action = keyAction(e.key);
    if (flow) {
      if (action === "confirm") pendingKeys.confirm = true;
      if (action === "pause") pendingKeys.pause = true;
      if (action === "exit") { pendingKeys.exit = true; e.preventDefault(); }
      return;
    }
    if (action === "exit" && router.route.kind !== "hub") {
      e.preventDefault();
      router.navigate({ kind: "hub" });
    }
  });

  let lastTickMs = performance.now();
  stage.app.ticker.add(() => {
      const now = performance.now();
      const dt = Math.max(0, now - lastTickMs);
      lastTickMs = now;
      audio.update(dt);
      if (pipeline) {
      lastTracked = pipeline.process(now, dev.fixture ? 1280 : video.videoWidth, dev.fixture ? 720 : video.videoHeight);
      if (showPoseDebug) {
        poseOverlay.update({
          poses: lastTracked.poses,
          foreground: lastTracked.foreground,
          activeSmoothed: lastTracked.active,
          calibration: lastTracked.calibration,
          calibrationBox: pipeline.calibrator.config.box,
          playZone: { x: 160, y: 80, w: 1600, h: 1000 },
        });
      }
      }

      // A game module may end its own round (flow.endRound); mirror the round_ended handling.
      const phaseBeforeTick = flow ? flow.current : null;

      // Round flow step
      if (flow) {
        const g = gestures.update(lastTracked?.active ?? null, now);
        handleFlowEvents(flow.update(now, {
          pose: lastTracked?.active ?? null,
          armsOut: g.armsOut,
          handsUp: g.handsUp,
          confirm: pendingKeys.confirm,
          pause: pendingKeys.pause,
          exit: pendingKeys.exit,
        }));
      }
      pendingKeys.confirm = pendingKeys.pause = pendingKeys.exit = false;
      // A game module may replay from round-over (flow.replay()); mirror the replay handling.
      if (flow && phaseBeforeTick === "round-over" && flow.current === "countdown" && !flowEvents.slice(-4).some((e) => e.type === "replay")) {
        handleFlowEvents([{ type: "replay", atMs: now }]);
      }
      if (flow && phaseBeforeTick !== "round-over" && flow.current === "round-over" && !flowEvents.slice(-4).some((e) => e.type === "round_ended")) {
        handleFlowEvents([{ type: "round_ended", atMs: now }]);
      }

      chrome.update({
        phase: flow ? flow.current : null,
        countdownStep: flow ? flow.countdownStep : null,
        soundPrompt: !audio.unlock.unlocked,
        muted: audio.muted,
      });
  });

  stage.onLayout(refreshStatus);
  refreshStatus();

  (window as unknown as { __fitnessHub?: unknown }).__fitnessHub = {
    bootMode,
    dev,
    detectorName,
    get flow() { return flow ? { phase: flow.current, countdown: flow.countdownStep, baseline: flow.calibrationBaseline } : null; },
    get flowEvents() { return flowEvents; },
    get audio() { return { unlocked: audio.unlock.unlocked, muted: audio.muted, loaded: audio.engine.loaded, history: audio.history }; },
    endRound: () => { if (flow) handleFlowEvents(flow.endRound(performance.now())); },
    get route() { return router.route; },
    get mountedGame() { return shell.mountedGame?.id ?? null; },
    get layout() { return stage.layout; },
    get tracked() {
      const t = lastTracked;
      if (!t) return null;
      return {
        poses: t.poses.length,
        active: t.foreground.index,
        twoPlayer: {
          p1: t.twoPlayer.p1 ? Math.round(t.twoPlayer.slots.p1.centerX ?? -1) : null,
          p2: t.twoPlayer.p2 ? Math.round(t.twoPlayer.slots.p2.centerX ?? -1) : null,
          p1Held: t.twoPlayer.slots.p1.held,
          p2Held: t.twoPlayer.slots.p2.held,
        },
        scores: t.foreground.scores.map((s) => ({ index: s.index, score: s.score, rejected: s.rejected, seated: s.seated, torso: s.metrics.torsoHeight })),
        calibration: t.calibration,
      };
    },
    navigate: (hash: string) => { window.location.hash = hash; },
    progression,
  };
}

main().catch((e: unknown) => { console.error("BOOT_ERROR", e); });
