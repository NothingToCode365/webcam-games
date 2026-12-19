import { Application } from "pixi.js";
import { fit16x9 } from "./layout.ts";

/** Pale enclosure glass. This is the whole "zoo" until later stages add the mess. */
export const ZOO_BACKGROUND = 0x9fd4c8;

export async function mountStage(parent: HTMLElement): Promise<Application> {
  const app = new Application();
  const size = fit16x9(window.innerWidth, window.innerHeight);
  await app.init({
    width: Math.max(size.width, 16),
    height: Math.max(size.height, 9),
    backgroundColor: ZOO_BACKGROUND,
    antialias: true,
  });
  parent.replaceChildren(app.canvas);

  const onResize = (): void => {
    const next = fit16x9(window.innerWidth, window.innerHeight);
    if (next.width < 16 || next.height < 9) return;
    app.renderer.resize(next.width, next.height);
  };
  window.addEventListener("resize", onResize);
  return app;
}
