import { Application, Container, Graphics, Text, TextStyle } from "pixi.js";
import {
  ACTION_SAFE,
  DESIGN_HEIGHT,
  DESIGN_WIDTH,
  FLOOR,
  FLOOR_HORIZON_Y,
  TITLE_SAFE,
  computeStageLayout,
  perspectiveX,
  screenToStage,
  type Point,
  type StageLayout,
} from "./layout.ts";

/** Letterbox / pillarbox bars around the frame. */
export const BAR_COLOR = 0x120e0b;

export interface ArStageElements {
  /** Full-window container. */
  stage: HTMLElement;
  /** The letterboxed 1920x1080 frame. */
  frame: HTMLElement;
  video: HTMLVideoElement;
  /** Simulated living-room backdrop, shown when the webcam is skipped. */
  simRoom: HTMLElement;
  /** Host for the transparent Pixi canvas. */
  overlay: HTMLElement;
}

/** Named layers, bottom to top, so games and the hub plug into fixed slots. */
export interface StageLayers {
  /** Full-stage AR guides (floor mat, calibration frames). May reach the stage edges. */
  ar: Container;
  /** Mounted view: hub, game module, leaderboard. */
  view: Container;
  /** Persistent chrome above views (banners, debug). */
  chrome: Container;
}

export interface ArStage {
  app: Application;
  readonly layers: StageLayers;
  readonly layout: StageLayout;
  /** Show or hide the simulated living-room backdrop. */
  setSimulatedRoom(on: boolean): void;
  /** Show or hide the floor-horizon / safe-margin debug guides. */
  setGuides(on: boolean): void;
  toStage(clientX: number, clientY: number): Point;
  onLayout(cb: (layout: StageLayout) => void): void;
}

/** Simulated living-room backdrop (inline SVG, no network): wall, window, couch, floor, rug. */
export function simulatedRoomSvg(): string {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080" preserveAspectRatio="none">'
    + '<rect width="1920" height="700" fill="#cdbfa8"/>'
    + '<rect y="700" width="1920" height="380" fill="#9a7654"/>'
    + '<rect y="690" width="1920" height="16" fill="#7d5d40"/>'
    + '<rect x="1320" y="110" width="420" height="380" rx="12" fill="#f3e7bf"/>'
    + '<rect x="1340" y="130" width="380" height="340" fill="#cfe6f2"/>'
    + '<rect x="1520" y="130" width="20" height="340" fill="#f3e7bf"/>'
    + '<rect x="1340" y="290" width="380" height="20" fill="#f3e7bf"/>'
    + '<rect x="180" y="420" width="760" height="300" rx="40" fill="#6f7f8c"/>'
    + '<rect x="220" y="360" width="680" height="140" rx="40" fill="#7f8f9c"/>'
    + '<ellipse cx="960" cy="930" rx="720" ry="130" fill="#b9584a" opacity="0.8"/>'
    + '<ellipse cx="960" cy="930" rx="560" ry="95" fill="#d98b6a" opacity="0.8"/>'
    + "</svg>";
  return "data:image/svg+xml;utf8," + encodeURIComponent(svg);
}

/** Live-camera AR stage: mirrored video under a transparent PixiJS canvas, both inside the letterboxed frame. */
export async function mountArStage(el: ArStageElements): Promise<ArStage> {
  const app = new Application();
  await app.init({
    resizeTo: el.frame,
    backgroundAlpha: 0,
    antialias: true,
    autoDensity: true,
    resolution: Math.min(window.devicePixelRatio || 1, 2),
  });
  el.overlay.replaceChildren(app.canvas);
  el.simRoom.style.background = 'center / 100% 100% no-repeat url("' + simulatedRoomSvg() + '")';

  const root = new Container();
  root.label = "stage-root";
  app.stage.addChild(root);

  const ar = new Container();
  ar.label = "layer-ar";
  const view = new Container();
  view.label = "layer-view";
  const guides = buildGuides();
  guides.visible = false;
  const chrome = new Container();
  chrome.label = "layer-chrome";
  root.addChild(ar, view, guides, chrome);

  // The frame has no size until it is placed, and Pixi falls back to 800x600 when
  // resizeTo measures 0. Size the frame before measuring; later resizes follow it.
  const initial = computeStageLayout(window.innerWidth, window.innerHeight);
  el.frame.style.width = initial.width + "px";
  el.frame.style.height = initial.height + "px";
  app.renderer.resize(Math.max(1, initial.width), Math.max(1, initial.height));

  let layout = initial;
  const listeners: ((l: StageLayout) => void)[] = [];

  const apply = (): void => {
    layout = computeStageLayout(window.innerWidth, window.innerHeight);
    // Place the frame on the letterboxed rectangle; video, room and canvas fill the frame,
    // so every layer shares the same 1920x1080 coordinate system.
    el.frame.style.left = layout.offsetX + "px";
    el.frame.style.top = layout.offsetY + "px";
    el.frame.style.width = layout.width + "px";
    el.frame.style.height = layout.height + "px";
    // Keep the canvas matched to the frame even if the frame was resized by CSS alone.
    if (layout.width > 0 && layout.height > 0 && (app.screen.width !== layout.width || app.screen.height !== layout.height)) {
      app.renderer.resize(layout.width, layout.height);
    }
    root.scale.set(layout.scale);
    root.position.set(0, 0);
    for (const cb of listeners) cb(layout);
  };
  apply();
  app.renderer.on("resize", apply);
  window.addEventListener("resize", apply);

  return {
    app,
    layers: { ar, view, chrome },
    get layout() {
      return layout;
    },
    setSimulatedRoom(on) {
      el.simRoom.classList.toggle("on", on);
      el.video.style.visibility = on ? "hidden" : "visible";
    },
    setGuides(on) {
      guides.visible = on;
    },
    toStage(clientX, clientY) {
      const rect = app.canvas.getBoundingClientRect();
      // Canvas-relative pixels -> viewport pixels -> logical stage.
      return screenToStage(layout, clientX - rect.left + layout.offsetX, clientY - rect.top + layout.offsetY);
    },
    onLayout(cb) {
      listeners.push(cb);
    },
  };
}

function label(text: string, x: number, y: number): Text {
  const t = new Text({
    text,
    style: new TextStyle({ fontFamily: "ui-monospace, Menlo, monospace", fontSize: 22, fill: 0xffffff, stroke: { color: 0x000000, width: 4 } }),
  });
  t.position.set(x, y);
  return t;
}

/** Debug-only floor horizon, perspective track edges and TV safe margins. */
export function buildGuides(): Container {
  const c = new Container();
  c.label = "debug-guides";
  const g = new Graphics();

  // Safe margins
  g.rect(ACTION_SAFE.x, ACTION_SAFE.y, ACTION_SAFE.w, ACTION_SAFE.h).stroke({ width: 3, color: 0x5fd6a6, alpha: 0.9 });
  g.rect(TITLE_SAFE.x, TITLE_SAFE.y, TITLE_SAFE.w, TITLE_SAFE.h).stroke({ width: 3, color: 0xffc93c, alpha: 0.9 });

  // Floor horizon through the vanishing point
  g.moveTo(0, FLOOR_HORIZON_Y).lineTo(DESIGN_WIDTH, FLOOR_HORIZON_Y).stroke({ width: 3, color: 0xff6f61, alpha: 0.9 });

  // Perspective track: lane edges of the Jungle Dodge kit at the near edge, drawn from far edge to bottom
  for (const xNear of [150, 690, 1230, 1770]) {
    g.moveTo(perspectiveX(xNear, FLOOR.farEdgeY), FLOOR.farEdgeY)
      .lineTo(perspectiveX(xNear, DESIGN_HEIGHT), DESIGN_HEIGHT)
      .stroke({ width: 3, color: 0x4fb3f6, alpha: 0.8 });
  }
  g.moveTo(perspectiveX(150, FLOOR.farEdgeY), FLOOR.farEdgeY)
    .lineTo(perspectiveX(1770, FLOOR.farEdgeY), FLOOR.farEdgeY)
    .stroke({ width: 3, color: 0x4fb3f6, alpha: 0.8 });

  // Centre cross
  g.moveTo(DESIGN_WIDTH / 2 - 30, DESIGN_HEIGHT / 2).lineTo(DESIGN_WIDTH / 2 + 30, DESIGN_HEIGHT / 2)
    .moveTo(DESIGN_WIDTH / 2, DESIGN_HEIGHT / 2 - 30).lineTo(DESIGN_WIDTH / 2, DESIGN_HEIGHT / 2 + 30)
    .stroke({ width: 2, color: 0xffffff, alpha: 0.7 });
  c.addChild(g);

  c.addChild(label("action safe", ACTION_SAFE.x + 8, ACTION_SAFE.y + 4));
  c.addChild(label("title safe", TITLE_SAFE.x + 8, TITLE_SAFE.y + 4));
  c.addChild(label("floor horizon y=" + FLOOR_HORIZON_Y, 20, FLOOR_HORIZON_Y + 6));
  return c;
}
