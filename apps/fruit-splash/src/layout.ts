/** Logical design frame, from the Designer's gameplay-tunables.json (stage.design_*). */
export const DESIGN_WIDTH = 1920;
export const DESIGN_HEIGHT = 1080;

export interface Point {
  x: number;
  y: number;
}

/** How the 1920x1080 frame sits inside a viewport, in CSS pixels. */
export interface StageLayout {
  /** CSS pixels per logical pixel. */
  scale: number;
  /** Left edge of the frame in the viewport (pillarbox width). */
  offsetX: number;
  /** Top edge of the frame in the viewport (letterbox height). */
  offsetY: number;
  /** Rendered frame size. */
  width: number;
  height: number;
  viewportWidth: number;
  viewportHeight: number;
}

/**
 * Largest 1920x1080 rectangle that fits the viewport, centred.
 * Degenerate viewports (0 or negative) give scale 0.
 */
export function computeStageLayout(viewportWidth: number, viewportHeight: number): StageLayout {
  const vw = Math.max(0, viewportWidth);
  const vh = Math.max(0, viewportHeight);
  const scale = vw === 0 || vh === 0 ? 0 : Math.min(vw / DESIGN_WIDTH, vh / DESIGN_HEIGHT);
  const width = DESIGN_WIDTH * scale;
  const height = DESIGN_HEIGHT * scale;
  return {
    scale,
    offsetX: (vw - width) / 2,
    offsetY: (vh - height) / 2,
    width,
    height,
    viewportWidth: vw,
    viewportHeight: vh,
  };
}

/** Viewport CSS pixel -> logical stage coordinate. Points in the bars fall outside 0..1920 / 0..1080. */
export function screenToStage(layout: StageLayout, x: number, y: number): Point {
  if (layout.scale <= 0) return { x: 0, y: 0 };
  return {
    x: (x - layout.offsetX) / layout.scale,
    y: (y - layout.offsetY) / layout.scale,
  };
}

/** Logical stage coordinate -> viewport CSS pixel. */
export function stageToScreen(layout: StageLayout, x: number, y: number): Point {
  return {
    x: layout.offsetX + x * layout.scale,
    y: layout.offsetY + y * layout.scale,
  };
}

/** True when a logical point is inside the 1920x1080 frame. */
export function insideStage(p: Point): boolean {
  return p.x >= 0 && p.x <= DESIGN_WIDTH && p.y >= 0 && p.y <= DESIGN_HEIGHT;
}
