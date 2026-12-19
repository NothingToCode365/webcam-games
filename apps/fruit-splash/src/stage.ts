import { Application, Container } from "pixi.js";
import { computeStageLayout, screenToStage, type Point, type StageLayout } from "./layout.ts";

/** Letterbox / pillarbox bars behind the frame. */
export const BAR_COLOR = 0x1d2a1a;

export interface Stage {
  app: Application;
  /** Everything drawn in 1920x1080 logical coordinates goes here. */
  root: Container;
  readonly layout: StageLayout;
  /** Viewport CSS pixel (relative to the canvas) -> logical stage coordinate. */
  toStage(clientX: number, clientY: number): Point;
  onLayout(cb: (layout: StageLayout) => void): void;
}

/** Full-window PixiJS canvas with a centred, scaled 1920x1080 root container. */
export async function mountStage(parent: HTMLElement): Promise<Stage> {
  const app = new Application();
  await app.init({
    resizeTo: window,
    backgroundColor: BAR_COLOR,
    antialias: true,
    autoDensity: true,
    resolution: Math.min(window.devicePixelRatio || 1, 2),
  });
  parent.replaceChildren(app.canvas);

  const root = new Container();
  root.label = "stage-root";
  app.stage.addChild(root);

  let layout = computeStageLayout(window.innerWidth, window.innerHeight);
  const listeners: ((l: StageLayout) => void)[] = [];

  const apply = (): void => {
    layout = computeStageLayout(window.innerWidth, window.innerHeight);
    root.scale.set(layout.scale);
    root.position.set(layout.offsetX, layout.offsetY);
    for (const cb of listeners) cb(layout);
  };
  apply();

  // Pixi resizes the canvas itself (resizeTo); re-fit the root after it.
  app.renderer.on("resize", apply);
  window.addEventListener("resize", apply);

  return {
    app,
    root,
    get layout() {
      return layout;
    },
    toStage(clientX, clientY) {
      const rect = app.canvas.getBoundingClientRect();
      return screenToStage(layout, clientX - rect.left, clientY - rect.top);
    },
    onLayout(cb) {
      listeners.push(cb);
    },
  };
}
