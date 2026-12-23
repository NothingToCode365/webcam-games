import { Container, Sprite } from "pixi.js";
import { BrowserCamera } from "./camera.ts";
import { cameraBannerText, resolveBootMode, type BootMode } from "./boot.ts";
import { devOptions } from "./dev.ts";
import { fit16x9 } from "./layout.ts";
import { installSameOriginGuard } from "@webcam-games/net";
import { mountStage } from "./stage.ts";
import { LocalPoseDetector } from "./tracking/pose-landmarker.ts";
import { TrackingSession } from "./tracking/session.ts";
import type { Landmark } from "./tracking/types.ts";
import { SPAWN } from "./game/config.ts";
import { fixturePoseAt } from "./game/fixture.ts";
import { Flow } from "./game/flow.ts";
import { readGestures } from "./game/gestures.ts";
import { Simulation } from "./game/sim.ts";
import { SteerTracker } from "./game/steering.ts";
import { loadArt, loadFonts } from "./render/assets.ts";
import { Ground } from "./render/ground.ts";
import { RiderView } from "./render/rider.ts";
import { WorldView } from "./render/world.ts";
import { Hud } from "./ui/hud.ts";
import { CameraBanner, GameOverCard, MessageOverlay, SoundPrompt, TitleOverlay } from "./ui/overlays.ts";
import { Effects } from "./render/effects.ts";
import { Slipstream } from "./game/slipstream.ts";
import { brakeFactor, edgeBlurPx, parallaxOffset, speedFeel01 } from "./game/speedfeel.ts";
import { TUNABLES } from "./game/tunables.ts";
import { project } from "./game/projection.ts";
import { PROJECTION as P } from "./game/config.ts";
import { labelText } from "./ui/atoms.ts";
import { PixiSoundEngine } from "./audio/engine.ts";
import { AudioDirector } from "./audio/director.ts";
import { UnlockState } from "./audio/unlock.ts";
import { AUDIO } from "./game/config.ts";
import { halfWidthLane } from "./game/collision.ts";
import { RIDER } from "./game/config.ts";

installSameOriginGuard(window.location.origin);

const BEST_KEY = "sled-surfers.best";

function readBest(): number {
  try {
    return Number(window.localStorage.getItem(BEST_KEY) ?? 0) || 0;
  } catch {
    return 0;
  }
}

function writeBest(v: number): void {
  try {
    window.localStorage.setItem(BEST_KEY, String(Math.floor(v)));
  } catch {
    /* storage unavailable */
  }
}

class Keyboard {
  left = false;
  right = false;
  toggle = false;
  constructor() {
    window.addEventListener("keydown", (e) => {
      if (e.key === "ArrowLeft") this.left = true;
      if (e.key === "ArrowRight") this.right = true;
      if ((e.key === " " || e.key === "Enter") && !e.repeat) this.toggle = true;
    });
    window.addEventListener("keyup", (e) => {
      if (e.key === "ArrowLeft") this.left = false;
      if (e.key === "ArrowRight") this.right = false;
    });
  }
  get steer(): number {
    return (this.right ? 1 : 0) - (this.left ? 1 : 0);
  }
}

async function main(): Promise<void> {
  const video = document.querySelector<HTMLVideoElement>("#camera");
  const stageEl = document.querySelector<HTMLElement>("#stage");
  if (!video || !stageEl) throw new Error("missing #camera or #stage");

  const dev = devOptions(window.location.search, import.meta.env.DEV);
  const app = await mountStage(stageEl);
  const root = new Container();
  app.stage.addChild(root);
  const fit = (): void => {
    const size = fit16x9(window.innerWidth, window.innerHeight);
    root.scale.set(size.width / 1920);
  };
  fit();
  window.addEventListener("resize", fit);

  await loadFonts();
  const t = await loadArt();

  // Layers, back to front.
  const sky = new Sprite(t.bg_sky);
  const far = new Container();
  for (const x of [-1920, 0, 1920]) {
    const s = new Sprite(t.bg_far);
    s.position.set(x, 430 - 420);
    far.addChild(s);
  }
  const ground = new Ground(t.tile_ice, t.tile_snow);
  const world = new WorldView(t);
  const rider = new RiderView(t);
  const chevrons = new Container();
  const chevSprites: Sprite[] = [];
  for (let i = 0; i < 6; i++) {
    const c = new Sprite(t.hud_chevron);
    c.anchor.set(0.5);
    c.scale.set(0.7);
    chevSprites.push(c);
    chevrons.addChild(c);
  }
  const hud = new Hud(t);
  const title = new TitleOverlay(t);
  const message = new MessageOverlay(t);
  const fx = new Effects(t);
  const blurEnabled = new URLSearchParams(window.location.search).get("blur") !== "0";
  const slip = new Slipstream();
  const callout = labelText("", 64, 0xffd23f, "700", 8);
  callout.anchor.set(0.5);
  callout.visible = false;
  let calloutMs = 0;
  const gameOverCard = new GameOverCard(t);
  root.addChild(sky, far, ground.view, world.view, fx.behind, rider.view, chevrons, fx.front, callout, hud, title, message, gameOverCard);

  // Input
  const keyboard = dev.keyboard ? new Keyboard() : null;
  let session: TrackingSession | null = null;
  const noCamera = dev.keyboard || dev.fixture;
  let bootMode: BootMode | "dev" = "dev";
  if (!noCamera) {
    bootMode = await resolveBootMode(new BrowserCamera(video), {
      isSecureContext: window.isSecureContext,
      hasMediaDevices: Boolean(navigator.mediaDevices?.getUserMedia),
    });
    if (bootMode === "tracking") {
      try {
        session = new TrackingSession(video, await LocalPoseDetector.create(video));
      } catch (error) {
        console.warn("Pose tracking unavailable.", error);
        bootMode = "denied";
      }
    }
  }
  const bannerText = cameraBannerText(bootMode);
  const banner = bannerText ? new CameraBanner(t, bannerText) : null;
  if (banner) root.addChild(banner);

  const flow = new Flow();
  const tracker = new SteerTracker();
  let best = readBest();
  let sim = new Simulation(SPAWN.seed, best);
  let clock = 0;
  let fixtureClock = 0;
  let kbSteer = 0;
  const startAt = performance.now();

  if (dev.autostart || dev.scene === "play" || (dev.scene && ["lives", "boost", "gameover", "pads"].includes(dev.scene))) {
    flow.command("toggle");
  }

  // Audio: unlocked by any key, pointer or remote press; play never waits on it.
  const audio = new PixiSoundEngine();
  const director = new AudioDirector(audio);
  const unlock = new UnlockState(audio.contextState);
  const soundPrompt = new SoundPrompt(t);
  root.addChild(soundPrompt);
  audio.onStateChange((state) => unlock.contextState(state));
  let audioReady = false;
  void audio.load().then(() => {
    audioReady = true;
    director.begin();
  });
  let unlockCuePending = false;
  const onGesture = (): void => {
    if (unlock.unlocked) return;
    unlock.gesture();
    unlockCuePending = true;
    void audio.resume().then(() => unlock.contextState(audio.contextState));
  };
  window.addEventListener("keydown", onGesture);
  window.addEventListener("pointerdown", onGesture);
  window.addEventListener("touchend", onGesture);
  let muted = false;
  window.addEventListener("keydown", (e) => {
    if (e.key === "m" || e.key === "M") {
      muted = !muted;
      audio.setMuted(muted);
    }
  });

  let staged = false;
  /** Dev-only staged scenes for screenshots: ?scene=lives|boost|gameover. */
  const stageScene = (done: boolean): boolean => {
    if (done || !dev.scene) return done;
    if (!import.meta.env.DEV) return true;
    if (dev.scene === "lives") {
      if (sim.distance < 150) return false;
      sim.lives.reset();
      sim.lives.hit("snowplow");
      sim.lives.update(5000);
      sinceLossMs = 3000;
      sim.entities.push({ id: 999999, kind: "heart", laneX: sim.laneX, s: sim.distance + 9, row: -1, solid: false, taken: false });
      return true;
    }
    if (dev.scene === "boost") {
      if (sim.distance < 150) return false;
      sim.lives.reset();
      sim.speed.pad();
      sim.speed.pad();
      slip.flare(0.85);
      callout.text = "BOOST!";
      calloutMs = 1e9;
      fx.burst(riderGround(), false, true);
      return true;
    }
    if (dev.scene === "pads") {
      if (sim.distance < 150) return false;
      sim.lives.reset();
      sim.entities.push({ id: 999998, kind: "speed_pad", laneX: 0.3, s: sim.distance + 12, row: -1, solid: false, taken: false });
      return true;
    }
    if (dev.scene === "gameover") {
      if (sim.distance < 300) return false;
      for (let i = 0; i < 3; i++) {
        sim.lives.hit("snowplow");
        sim.lives.update(5000);
      }
      sim.gameOver = true;
      flow.gameOver();
      return true;
    }
    return done;
  };
  let prevPhaseForAudio = flow.phase;
  let sinceLossMs = 1e9;
  let overMs = 0;
  let prevSlip = 0;
  const riderGround = (): { x: number; y: number } => {
    const p = project(sim.laneX, P.riderZ, sim.cameraLaneX);
    return { x: p.x, y: p.y };
  };
  let prevStartProgress = 0;
  let wasAirborne = false;
  let frameEvents: ReturnType<Simulation["update"]> = [];
  const nearMissChecked = new Set<number>();

  const frameTimes: number[] = [];
  let lastFrameAt = performance.now();
  app.ticker.add((ticker) => {
    const frameStart = performance.now();
    const dtMs = Math.min(50, ticker.deltaMS);
    clock += dtMs;
    const now = performance.now();

    let landmarks: readonly Landmark[] | null = null;
    if (dev.fixture) {
      fixtureClock = now - startAt + (dev.autostart ? 1500 : 0);
      landmarks = fixturePoseAt(fixtureClock);
    } else if (session) {
      landmarks = session.tick(now)?.landmarks ?? null;
    }

    const steerState = tracker.update(landmarks, now);
    const gestures = readGestures(landmarks);

    let steer = steerState.steer;
    let tilt = steerState.tiltDeg;
    let zone = steerState.zone;
    if (keyboard) {
      if (keyboard.toggle) {
        keyboard.toggle = false;
        if (flow.phase === "crashed") flow.command("toggle");
        else flow.command("toggle");
      }
      kbSteer += (keyboard.steer - kbSteer) * Math.min(1, dtMs / 120);
      steer = kbSteer;
      tilt = kbSteer * 32;
      zone = Math.abs(kbSteer) < 0.05 ? "dead" : Math.abs(kbSteer) > 0.95 ? "full" : "steer";
    }

    const lost = keyboard ? false : steerState.lost;
    const prevPhase = flow.phase;
    flow.update(keyboard ? { armsOut: false, handsUp: false, tracked: true } : gestures, dtMs, lost);
    if (prevPhase !== "playing" && flow.phase === "playing" && prevPhase !== "paused") {
      sim = new Simulation(SPAWN.seed + Math.floor(clock / 1000), best);
      staged = false;
      world.clear();
    }

    frameEvents = [];
    // Game-over brake: the world keeps moving for 400 ms, slowing to a stop, then freezes.
    if (flow.phase === "gameover" && overMs < TUNABLES.lives.game_over.brake_ms) {
      sim.update(0, dtMs * brakeFactor(overMs), 1, 0);
    }
    if (flow.phase === "playing") {
      const scale = keyboard ? 1 : steerState.timeScale;
      frameEvents = sim.update(steer, dtMs, scale, tilt);
      staged = stageScene(staged);
      if (staged && dev.scene && import.meta.env.DEV && dev.scene !== "gameover") sim.lives.update(dev.scene === "lives" ? -1e6 : 1e6);
      if (staged && dev.scene === "pads" && import.meta.env.DEV) { const pd = sim.entities.find((e) => e.id === 999998); if (pd && pd.s - sim.distance < 7) { pd.s = sim.distance + 12; pd.taken = false; } }
      if (staged && dev.scene === "lives" && import.meta.env.DEV) { const h = sim.entities.find((e) => e.id === 999999); if (h && !h.taken && h.s - sim.distance < 6) h.s = sim.distance + 9; }
      if (staged && dev.scene === "boost" && import.meta.env.DEV) {
        sim.speed.pad();
        sim.speed.pad();
        slip.flare(1);
      }
      for (const ev of frameEvents) {
        if (ev.type === "lifeLost" && ev.gameOver) flow.gameOver();
        if (ev.type === "land") fx.burst(riderGround(), ev.clean);
        if (ev.type === "pad") fx.burst(riderGround(), false, true);
        if (ev.type === "land" || ev.type === "pad") {
          slip.flare(ev.type === "pad" ? 0.85 : 1);
          callout.text = ev.type === "pad" ? "BOOST!" : ev.clean ? "CLEAN!" : "BOOST!";
          calloutMs = 900;
        }
        if (ev.type === "lifeLost") sinceLossMs = 0;
      }
      for (const ev of frameEvents) {
        if (ev.type === "bonk") rider.bonk();
      }
      if (sim.score.best > best) {
        best = sim.score.best;
        writeBest(best);
      }
    }

    sinceLossMs += dtMs;
    // Game over brake: 400 ms.
    if (flow.phase === "gameover") overMs += dtMs;
    else overMs = 0;

    // Audio
    if (audioReady) {
      if (unlockCuePending && unlock.unlocked) {
        unlockCuePending = false;
        director.unlocked();
      }
      const audioEvents: ({ type: "coin" | "gem" | "ramp" | "newBest" } | { type: "bonk"; kind: "pine" | "lamp_post" | "snowplow" | "ice_wall" })[] = [];
      if (flow.phase === "playing" || prevPhaseForAudio === "playing") {
        for (const ev of frameEvents) if (ev.type === "coin" || ev.type === "gem" || ev.type === "ramp" || ev.type === "newBest" || ev.type === "bonk") audioEvents.push(ev as never);
      }
      let nearMiss = false;
      if (flow.phase === "playing") {
        for (const e of sim.entities) {
          if (!e.solid || e.taken || nearMissChecked.has(e.id)) continue;
          if (e.s < sim.distance - 1.5 && e.s > sim.distance - 6) {
            nearMissChecked.add(e.id);
            const gap = Math.abs(e.laneX - sim.laneX) - (RIDER.halfWidthLane + halfWidthLane(e.kind));
            if (gap > 0 && gap < AUDIO.nearMissLane && !sim.airborne) nearMiss = true;
          }
        }
      }
      const landed = wasAirborne && !sim.airborne && flow.phase === "playing";
      wasAirborne = sim.airborne;
      const extra: ("lifeLost" | "lastLife" | "heart" | "pad" | "landBoost" | "landBoostClean" | "accelWhoosh")[] = [];
      for (const ev of frameEvents) {
        if (ev.type === "lifeLost") {
          extra.push("lifeLost");
          if (ev.lastLife) extra.push("lastLife");
        } else if (ev.type === "heart") extra.push("heart");
        else if (ev.type === "pad") extra.push("pad");
        else if (ev.type === "land") extra.push(ev.clean ? "landBoostClean" : "landBoost");
      }
      if (slip.slip > 0.6 && prevSlip <= 0.6) extra.push("accelWhoosh");
      prevSlip = slip.slip;
      director.frame({
        extra,
        phase: flow.phase,
        prevPhase: prevPhaseForAudio,
        startProgress: flow.startProgress,
        prevStartProgress,
        dtMs,
        nowMs: clock,
        mph: sim.speed.mph,
        steer,
        zone,
        lost,
        slowmo: !keyboard && steerState.timeScale < 1,
        events: audioEvents,
        landed,
        nearMiss,
      });
    }
    prevPhaseForAudio = flow.phase;
    prevStartProgress = flow.startProgress;
    soundPrompt.visible = unlock.showPrompt(flow.phase);

    // Draw world
    const idle = flow.phase === "title";
    ground.update(idle ? clock / 60 : sim.distance, sim.cameraLaneX);
    if (idle) {
      // title: empty chute with the rider waiting; keep course generated but don't simulate
      world.view.visible = false;
    } else {
      world.view.visible = true;
      world.draw(sim, clock);
    }
    const riderAt = rider.draw(sim, flow.phase === "playing" ? steer : 0, dtMs);
    // Invulnerability blink: alpha 1.0 / 0.35 alternating every 90 ms.
    rider.view.alpha = sim.lives.invulnerable && dev.scene !== "lives" && Math.floor(clock / 90) % 2 === 1 ? 0.35 : 1;
    if (!idle) {
      const mph = sim.speed.mph;
      const speed01 = Math.min(1, Math.max(0, (mph - 10) / (75 - 10)));
      slip.update(mph, dtMs, speed01);
      fx.update(dtMs, { x: riderAt.x, y: riderAt.y, laneX: sim.laneX, cameraLaneX: sim.cameraLaneX }, flow.phase === "playing" ? slip.slip : 0, speed01, sim.speed.boosting);
      // FOV widens up to 10% with speed: scale the world about the vanishing point.
      const widen = 0.1 * Math.pow(speed01, 1.2);
      const k = 1 / (1 + widen);
      // bg_far parallax: drifts sideways at 0.18x world speed, faster as speed rises.
      const par = parallaxOffset(sim.distance, speedFeel01(sim.speed.mph), 0.18) * 6;
      far.pivot.x = ((par % 1920) + 1920) % 1920 - 960;
      world.setBlur(blurEnabled ? edgeBlurPx(speedFeel01(sim.speed.mph), sim.speed.boosting) : 0);
      for (const layer of [far, ground.view, world.view, fx.behind]) {
        layer.scale.set(k);
        layer.position.set(960 * (1 - k) + (layer === far ? -sim.cameraLaneX * 40 * k : 0), 430 * (1 - k));
      }
      // Pull back: rider slightly smaller at speed... rider scale grows to 0.94 only marginally; keep base.
    } else {
      fx.vignette.alpha = 0;
    }
    calloutMs = Math.max(0, calloutMs - dtMs);
    callout.visible = calloutMs > 0 && flow.phase === "playing";
    callout.position.set(riderAt.x, riderAt.y - 330 - Math.min(900, 900 - Math.min(calloutMs, 900)) * 0.04);
    callout.alpha = Math.min(1, calloutMs / 250);
    if (flow.phase === "gameover") {
      world.view.alpha = ground.view.alpha = 0.55;
      gameOverCard.show(sim.score.metres, sim.score.coins, Math.max(best, sim.score.best), sim.score.newBest, flow.startProgress, dtMs);
    } else {
      world.view.alpha = ground.view.alpha = 1;
      gameOverCard.hide();
    }
    root.rotation = 0;

    // chevrons
    const count = Math.ceil(Math.abs(steer) * 3 - 0.001);
    const dir = steer >= 0 ? 1 : -1;
    chevSprites.forEach((c, i) => {
      const k = i % 3;
      const side = i < 3 ? 1 : -1;
      const show = flow.phase === "playing" && count > k && side === dir && zone !== "lost";
      c.visible = show;
      if (!show) return;
      const slide = ((clock % 400) / 400) * 12;
      c.scale.x = 0.7 * side;
      c.position.set(riderAt.x + side * (175 + k * 58 + slide), riderAt.y - 50);
      c.alpha = [1, 0.8, 0.35][k]!;
      c.tint = zone === "full" ? 0xffb020 : zone === "over" ? 0xff4d4d : 0x36d67a;
    });

    // HUD
    const fmt = (n: number): string => Math.floor(n).toLocaleString("en-US");
    hud.coins.set(String(sim.score.coins));
    hud.gems.set(String(sim.score.gems));
    hud.distance.set(fmt(sim.score.metres));
    hud.best.value.text = `${fmt(Math.max(best, sim.score.best))} m`;
    hud.setLives(sim.lives.count, sinceLossMs, clock);
    hud.speed.value.text = String(Math.round(flow.phase === "title" || flow.phase === "gameover" ? 0 : sim.speed.mph));
    hud.pause.setHold(flow.pauseProgress);
    hud.gauge.update(tilt, zone, steer, dtMs);
    hud.drawCamera(
      session ? video : null,
      landmarks,
      zone,
      dev.fixture ? "fixture pose (dev)" : dev.keyboard ? "keyboard mode (dev)" : bannerText ? "no camera" : null,
    );
    hud.visible = true;

    title.visible = flow.phase === "title";
    if (banner) {
      banner.visible = flow.phase === "title";
      // The banner takes the start prompt's place: arms out cannot start without a camera.
      title.prompt.visible = false;
    }
    title.prompt.setProgress(flow.startProgress);
    if (flow.phase === "title") {
      hud.coins.visible = hud.gems.visible = hud.distance.visible = false;
      hud.best.visible = hud.speed.visible = hud.pause.visible = hud.gauge.visible = false;
    } else {
      hud.coins.visible = hud.gems.visible = hud.distance.visible = true;
      hud.best.visible = hud.speed.visible = hud.pause.visible = hud.gauge.visible = true;
    }

    if (flow.phase === "paused") message.show("paused", keyboard ? "SPACE TO KEEP GOING" : "ARMS OUT WIDE TO KEEP GOING");
    else if (flow.phase === "playing" && lost) message.show("lost");
    else message.show(null);
    if (flow.phase === "paused") message.position.set(0, 0);
    root.alpha = 1;
    if (import.meta.env.DEV) {
      const nowF = performance.now();
      frameTimes.push(nowF - lastFrameAt);
      lastFrameAt = nowF;
      if (frameTimes.length > 600) frameTimes.shift();
      const sorted = [...frameTimes].sort((a, b) => a - b);
      (window as unknown as { __sledPerf?: unknown }).__sledPerf = {
        frames: frameTimes.length,
        medianIntervalMs: sorted[Math.floor(sorted.length / 2)],
        p95IntervalMs: sorted[Math.floor(sorted.length * 0.95)],
        cpuMs: nowF - frameStart,
      };
    }
  });
}

main().catch((e: unknown) => { console.error("BOOT_ERROR", e); });
