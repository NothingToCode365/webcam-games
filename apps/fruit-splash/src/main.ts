import { Container } from "pixi.js";
import audioManifest from "../public/audio/manifest.json" with { type: "json" };
import { AudioDirector, bgmForScreen } from "./audio/director.ts";
import { PixiSoundEngine } from "./audio/engine.ts";
import { readManifest } from "./audio/sources.ts";
import { isMuteKey, UnlockState } from "./audio/unlock.ts";
import { cameraBanner, resolveBootMode, type BootMode } from "./boot.ts";
import { BrowserCamera } from "./camera.ts";
import { devOptions, skipsCamera } from "./dev.ts";
import { FruitSplashSim, type SimEvent } from "./game/sim.ts";
import { BestScoreStore } from "./game/storage.ts";
import { TUNABLES } from "./game/tunables.ts";
import { attachMouse, MousePointer } from "./input/mouse.ts";
import { installSameOriginGuard } from "@webcam-games/net";
import { BootFeedbackLayer, ComboLayer } from "./render/arcade-fx.ts";
import { loadArt, loadFonts } from "./render/assets.ts";
import { SplashLayer, TrailLayer } from "./render/effects.ts";
import { FruitLayer } from "./render/fruits.ts";
import { buildOrchard } from "./render/orchard.ts";
import { mountStage } from "./stage.ts";
import { FixtureMultiPoseDetector } from "./tracking/fixtures.ts";
import { HandInputBridge } from "./tracking/input-bridge.ts";
import { LocalMultiPoseDetector } from "./tracking/pose-landmarker.ts";
import type { HandFrame } from "./tracking/types.ts";
import { ArcadeHud } from "./ui/arcade-hud.ts";
import { CameraBannerView, StatusPanel } from "./ui/placeholder.ts";
import { RoundOverScreen, type RoundOverChoice } from "./ui/round-over.ts";
import { TitleScreen, type TitleChoice } from "./ui/title.ts";
import { ToddlerHud } from "./ui/toddler-hud.ts";
import { MuteButton } from "./ui/mute-button.ts";
import type { HoverPoint } from "./ui/wave-hold.ts";

installSameOriginGuard(window.location.origin);

type Screen = "title" | "toddler" | "arcade" | "roundover";

const ARCADE_DURATION_MS = TUNABLES.modes.arcade_60s.duration_s * 1000;

async function main(): Promise<void> {
  const dev = devOptions(window.location.search);
  const stageEl = document.querySelector<HTMLElement>("#stage");
  const video = document.querySelector<HTMLVideoElement>("#camera");
  if (!stageEl || !video) throw new Error("missing #stage or #camera");

  const stage = await mountStage(stageEl);
  await Promise.all([loadArt(), loadFonts()]);
  stage.root.addChild(buildOrchard());

  // Camera
  let bootMode: BootMode = "dev";
  if (!skipsCamera(dev)) {
    bootMode = await resolveBootMode(new BrowserCamera(video), {
      isSecureContext: window.isSecureContext,
      hasMediaDevices: !!navigator.mediaDevices?.getUserMedia,
    });
  }

  // Hand input bridge
  let bridge: HandInputBridge | null = null;
  if (dev.fixture) {
    bridge = new HandInputBridge("fixture", new FixtureMultiPoseDetector(), { mode: "toddler" });
  } else if (dev.input === "mouse" || dev.input === "keyboard") {
    bridge = new HandInputBridge("mouse", null, { mode: "toddler" });
  } else if (bootMode === "tracking") {
    try {
      bridge = new HandInputBridge("camera", await LocalMultiPoseDetector.create(video), { mode: "toddler" });
    } catch (e) {
      console.error("POSE_INIT_ERROR", e);
    }
  }

  // Audio
  const audio = new PixiSoundEngine({ music: (TUNABLES as unknown as { audio: { bgm_volume: number } }).audio.bgm_volume, sfx: 1, ambience: 1 });
  const director = new AudioDirector(audio);
  const unlock = new UnlockState(audio.contextState);
  audio.onStateChange((s) => unlock.contextState(s));
  void audio.load(readManifest(audioManifest)).then(() => director.ensureBgm());
  let muted = false;
  const unlockAudio = (): void => {
    if (unlock.unlocked) return;
    unlock.gesture();
    void audio.resume().then(() => {
      unlock.contextState(audio.contextState);
      director.ensureBgm();
    });
  };

  const store = new BestScoreStore();

  // Layers
  const gameLayer = new Container();
  const fxLayer = new Container();
  const trailLayer = new TrailLayer();
  const calloutLayer = new Container();
  const uiLayer = new Container();
  stage.root.addChild(gameLayer, fxLayer, trailLayer.view, calloutLayer, uiLayer);

  const title = new TitleScreen();
  const hud = new ToddlerHud();
  const arcadeHud = new ArcadeHud();
  const roundOver = new RoundOverScreen();
  uiLayer.addChild(title.view, hud.view, arcadeHud.view, roundOver.view);
  const muteButton = new MuteButton();
  uiLayer.addChild(muteButton.view);
  title.setBest(store.getBest());

  const banner = cameraBanner(bootMode);
  if (banner) uiLayer.addChild(new CameraBannerView(banner).view);

  const status = new StatusPanel();
  status.view.visible = dev.debug;
  uiLayer.addChild(status.view);

  // Pointer
  const pointer = new MousePointer(stage.layout);
  attachMouse(stage.app.canvas, pointer, () => stage.layout);

  let screen: Screen = "title";
  let sim: FruitSplashSim | null = null;
  let fruits: FruitLayer | null = null;
  let splashes: SplashLayer | null = null;
  let combos: ComboLayer | null = null;
  let bootFx: BootFeedbackLayer | null = null;
  let seedCounter = 1;
  let arcadeBestAtStart = 0;
  let arcadeNewBest = false;
  let preview = false; // deterministic screenshot scenes do not advance on their own

  const clearGame = (): void => {
    gameLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    fxLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    calloutLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    fruits = null;
    splashes = null;
    combos = null;
    bootFx = null;
    sim = null;
  };

  const startGame = (mode: "toddler_endless" | "arcade_60s", seed?: number): void => {
    clearGame();
    sim = new FruitSplashSim({ mode, seed: seed ?? (Date.now() % 100000) + seedCounter++ });
    fruits = new FruitLayer(mode);
    splashes = new SplashLayer();
    combos = new ComboLayer();
    bootFx = new BootFeedbackLayer();
    gameLayer.addChild(fruits.view);
    fxLayer.addChild(splashes.view);
    calloutLayer.addChild(bootFx.view, combos.view);
    bridge?.sliceTracker.setMode(mode === "toddler_endless" ? "toddler" : "arcade");
  };

  const setScreen = (next: Screen): void => {
    screen = next;
    preview = false;
    title.view.visible = next === "title";
    hud.view.visible = next === "toddler";
    arcadeHud.view.visible = next === "arcade" || next === "roundover";
    if (next !== "roundover") roundOver.hide();
    // Round-Over shows only the dimmed orchard behind the card: no stray fruit, splashes or callouts.
    gameLayer.visible = next !== "roundover";
    fxLayer.visible = next !== "roundover";
    calloutLayer.visible = next !== "roundover";
    muteButton.view.visible = next !== "title";
    trailLayer.view.visible = next !== "roundover";

    if (next === "title") {
      clearGame();
      title.toddlerHold.reset();
      title.arcadeHold.reset();
      title.setBest(store.getBest());
    } else if (next === "toddler") {
      startGame("toddler_endless");
      hud.menuHold.reset();
      hud.setCount(0);
    } else if (next === "arcade") {
      startGame("arcade_60s");
      arcadeHud.menuHold.reset();
      arcadeHud.ticks.reset();
      arcadeBestAtStart = store.getBest();
      arcadeNewBest = false;
      arcadeHud.setScores(0, arcadeBestAtStart);
    }
    director.apply([{ type: "unduck" }]);
    director.playBgm(bgmForScreen(next));
  };

  const choose = (c: TitleChoice): void => {
    director.uiTap();
    setScreen(c === "toddler" ? "toddler" : "arcade");
  };

  const toggleMute = (): void => {
    muted = !muted;
    audio.setMuted(muted);
    muteButton.setMuted(muted);
  };

  const finishArcade = (): void => {
    if (!sim) return;
    const score = sim.score;
    const newBest = store.submit(score);
    arcadeNewBest = newBest;
    screen = "roundover";
    gameLayer.visible = false;
    fxLayer.visible = false;
    calloutLayer.visible = false;
    arcadeHud.view.visible = true;
    trailLayer.view.visible = false;
    arcadeHud.setScores(score, store.getBest());
    roundOver.show({ score, best: store.getBest(), sliced: sim.fruitsSliced, maxCombo: sim.maxCombo, newBest });
    director.apply([{ type: "duck", db: -6 }]);
    // sfx_round_over already played from the sim round_over event; only swap in the new-best sting.
    if (newBest) director.apply([{ type: "sfx", id: "sfx_new_best" }]);
  };

  const roundOverChoice = (c: RoundOverChoice): void => {
    director.uiTap();
    setScreen(c === "again" ? "arcade" : "toddler");
  };

  // Keyboard / clicks
  window.addEventListener("keydown", (e) => {
    unlockAudio();
    if (isMuteKey(e.key)) toggleMute();
    const confirm = (e.key === "Enter" || e.key === " ") && !e.repeat;
    if (screen === "title") {
      if (e.key === "ArrowRight") title.setFocus("arcade");
      if (e.key === "ArrowLeft") title.setFocus("toddler");
      if (confirm) choose(title.focus ?? "toddler");
    } else if (screen === "roundover") {
      if (confirm) {
        const c = roundOver.keyChoice();
        if (c) roundOverChoice(c);
      }
      if (e.key === "Escape" && !roundOver.lockout.locked) setScreen("title");
    } else if (e.key === "Escape") {
      setScreen("title");
    }
  });
  let pressedAt: { x: number; y: number } | null = null;
  stage.app.canvas.addEventListener("pointerdown", (e) => {
    unlockAudio();
    pressedAt = stage.toStage(e.clientX, e.clientY);
  });
  stage.app.canvas.addEventListener("pointerup", (e) => {
    const p = stage.toStage(e.clientX, e.clientY);
    if (!pressedAt || Math.hypot(p.x - pressedAt.x, p.y - pressedAt.y) > 30) return;
    if (muteButton.hit(p.x, p.y)) {
      toggleMute();
      return;
    }
    if (screen === "title") {
      const c = title.clickAt(p.x, p.y);
      if (c) choose(c);
    } else if (screen === "toddler") {
      if (hud.hitMenu(p.x, p.y)) setScreen("title");

    } else if (screen === "arcade") {
      if (arcadeHud.hitMenu(p.x, p.y)) setScreen("title");

    } else if (screen === "roundover") {
      const c = roundOver.clickAt(p.x, p.y);
      if (c) roundOverChoice(c);
    }
  });

  // Initial screen, including deterministic preview scenes.
  const scene = dev.scene;
  if (scene === "toddler") setScreen("toddler");
  else if (scene === "arcade" || scene === "roundover") {
    setScreen("arcade");
    setupArcadePreview(scene === "roundover");
  } else setScreen("title");

  function setupArcadePreview(roundOverScene: boolean): void {
    if (!sim || !fruits || !splashes || !combos || !bootFx) return;
    preview = true;
    startGame("arcade_60s", 11);
    const swipe = (x0: number, x1: number, y: number) => ({ segments: [{ prev: { x: x0, y }, curr: { x: x1, y }, velocityPxS: 3000, handId: "hand_0_left" as const }] });
    // advance clock to 18 s elapsed (42 s left), then stage the arrangement
    for (let t = 0; t < 18050; t += 50) sim!.step(50, null);
    sim!.entities.length = 0;
    sim!.halves.length = 0;
    sim!.addEntity("strawberry", 335, 640, 0, -300, 0.2);
    sim!.addEntity("boot", 1465, 565, 0, -260, 0.28);
    sim!.addEntity("pineapple", 560, 520, 0, -200, -0.3);
    sim!.addEntity("orange", 900, 400, 0, -200, 0.3);
    sim!.addEntity("banana", 760, 800, 0, -200, 0.4);
    
    const events: SimEvent[] = [];
    events.push(...sim!.step(16, swipe(600, 760, 520)));
    events.push(...sim!.step(120, swipe(800, 1010, 400)));
    for (const e of events) {
      if (e.type === "fruit_sliced") splashes!.spawn(e.kind, e.x, e.y, e.angleRad);
    }
    combos!.spawn("JUICY x3!", 15, 585, 375);
    combos!.update(200);
    bootFx!.spawn(1465, 565, "BOING! -5", 0.28);
    bootFx!.update(120);
    fruits!.sync(sim!, 1000);
    if (!roundOverScene) drawPreviewTrails();
    arcadeHud.setScores(185, 245);
    arcadeHud.setTime(sim!.remainingMs, ARCADE_DURATION_MS);
    if (roundOverScene) {
      screen = "roundover";
      gameLayer.visible = false;
      fxLayer.visible = false;
      calloutLayer.visible = false;
      trailLayer.view.visible = false;
      arcadeHud.setScores(260, 260);
      roundOver.show({ score: 260, best: 260, sliced: 42, maxCombo: 5, newBest: true });
      roundOver.update(400, []);
    }
  }

  /** Static trails for the deterministic arcade preview, echoing mock_gameplay_arcade.png. */
  function drawPreviewTrails(): void {
    const mk = (id: string, pts: [number, number][]) => ({
      id, player: 0, present: true, position: { x: pts[pts.length - 1][0], y: pts[pts.length - 1][1] },
      velocityPxS: 900, slicing: true, teleported: false, source: "pointer",
      trail: pts.map(([x, y], i) => ({ x, y, t: i * 20 })),
    });
    const lerp = (a: [number, number], b: [number, number], n: number): [number, number][] =>
      Array.from({ length: n }, (_, i) => [a[0] + ((b[0] - a[0]) * i) / (n - 1), a[1] + ((b[1] - a[1]) * i) / (n - 1)] as [number, number]);
    const hands = [
      mk("hand_0_left", lerp([470, 700], [760, 500], 14)),
      mk("hand_1_right", lerp([860, 470], [1230, 300], 14)),
      mk("hand_2_coplay_a", lerp([1560, 640], [1660, 430], 12)),
    ];
    trailLayer.draw({ t: 0, hands, segments: [], players: [] } as unknown as HandFrame);
  }

  let last = performance.now();
  const fixtureStart = last;
  let handFrame: HandFrame | null = null;
  let wasSlicing = false;

  stage.app.ticker.add(() => {
    const now = performance.now();
    const dt = Math.min(50, now - last);
    last = now;

    if (bridge) {
      handFrame = bridge.source === "mouse" ? bridge.updateMouse(pointer.snapshot(), now) : bridge.updatePoses(now - fixtureStart);
    }
    if (!preview) trailLayer.draw(handFrame);

    const hovers: HoverPoint[] = [];
    if (handFrame && !preview) {
      for (const h of handFrame.hands) if (h.present && h.position) hovers.push({ x: h.position.x, y: h.position.y, id: h.id });
    }
    const anySlicing = !!handFrame?.hands.some((h) => h.slicing);
    if (anySlicing && !wasSlicing) director.swoosh(now);
    wasSlicing = anySlicing;

    if (preview) {
      // frozen preview
    } else if (screen === "title") {
      title.showPrompt = unlock.showPrompt("title");
      const choice = title.update(dt, hovers);
      if (choice) choose(choice);
    } else if (screen === "toddler" && sim && fruits && splashes) {
      if (hud.updateMenu(dt, hovers)) setScreen("title");
      else {
        const events: SimEvent[] = sim.step(dt, handFrame);
        for (const e of events) {
          if (e.type === "fruit_sliced") splashes.spawn(e.kind, e.x, e.y, e.angleRad);
        }
        director.simEvents(events);
        splashes.update(dt);
        fruits.sync(sim, sim.timeMs);
        hud.setCount(sim.fruitsSliced);
        hud.setShower(sim.showerActive, dt);
      }
    } else if (screen === "arcade" && sim && fruits && splashes && combos && bootFx) {
      if (arcadeHud.updateMenu(dt, hovers)) {
        setScreen("title");
      } else {
        // Remember boot positions before the step removes hit boots.
        const boots = new Map(sim.entities.filter((e) => e.kind === "boot").map((e) => [e.id, { x: e.x, y: e.y, r: e.rotation }]));
        const events: SimEvent[] = sim.step(dt, handFrame);
        for (const e of events) {
          if (e.type === "fruit_sliced") splashes.spawn(e.kind, e.x, e.y, e.angleRad);
          if (e.type === "combo_scored") combos.spawn(e.callout, e.bonus, e.x, e.y);
          if (e.type === "hazard_hit") {
            const b = boots.get(e.id);
            bootFx.spawn(e.x, e.y, e.callout, b?.r ?? 0);
          }
        }
        director.simEvents(events);
        splashes.update(dt);
        combos.update(dt);
        bootFx.update(dt);
        fruits.sync(sim, sim.timeMs);

        // Best updates immediately when the score passes it.
        if (sim.score > store.getBest()) {
          store.submit(sim.score);
          arcadeNewBest = true;
        }
        arcadeHud.setScores(sim.score, Math.max(store.getBest(), arcadeBestAtStart));
        if (arcadeHud.setTime(sim.remainingMs, ARCADE_DURATION_MS)) director.tick();

        if (sim.phase === "round_over") finishArcade();
      }
    } else if (screen === "roundover") {
      splashes?.update(dt);
      combos?.update(dt);
      bootFx?.update(dt);
      const c = roundOver.update(dt, hovers);
      if (c) roundOverChoice(c);
    }
    director.ensureBgm();

    if (dev.debug) {
      const l = stage.layout;
      status.set([
        "screen " + screen + "  input " + (bridge?.source ?? "none") + "  camera " + bootMode,
        "stage scale " + l.scale.toFixed(3),
        sim ? "score " + sim.score + "  sliced " + sim.fruitsSliced + "  entities " + sim.entities.length : "",
      ]);
    }
  });

  (window as unknown as { __fruitSplash?: unknown }).__fruitSplash = {
    bootMode,
    dev,
    get screen() { return screen; },
    get sim() { return sim; },
    get best() { return store.getBest(); },
    get newBest() { return arcadeNewBest; },
    get layout() { return stage.layout; },
    hands: () => handFrame,
  };
}

main().catch((e: unknown) => { console.error("BOOT_ERROR", e); });
