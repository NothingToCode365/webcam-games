/**
 * Pure geometry for the 1920x1080 live-camera AR stage.
 * Numbers come from the Designer's hub/ui-tunables.json (safe zones) and the
 * game kits (track projection: vanishing point, far/near edges).
 */

export const DESIGN_WIDTH = 1920;
export const DESIGN_HEIGHT = 1080;

export interface Point {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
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

/** Largest 1920x1080 rectangle that fits the viewport, centred. Degenerate viewports give scale 0. */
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
  return { x: (x - layout.offsetX) / layout.scale, y: (y - layout.offsetY) / layout.scale };
}

/** Logical stage coordinate -> viewport CSS pixel. */
export function stageToScreen(layout: StageLayout, x: number, y: number): Point {
  return { x: layout.offsetX + x * layout.scale, y: layout.offsetY + y * layout.scale };
}

/** True when a logical point is inside the 1920x1080 frame. */
export function insideStage(p: Point): boolean {
  return p.x >= 0 && p.x <= DESIGN_WIDTH && p.y >= 0 && p.y <= DESIGN_HEIGHT;
}

// ---------------------------------------------------------------- safe margins

/** 5% TV overscan: all HUD chrome, buttons and text stay inside. */
export const ACTION_SAFE: Rect = { x: 96, y: 54, w: 1728, h: 972 };
/** Preferred area for critical text. */
export const TITLE_SAFE: Rect = { x: 192, y: 108, w: 1536, h: 864 };

export function insideRect(p: Point, r: Rect): boolean {
  return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
}

/** Clamp a point into a rectangle. */
export function clampToRect(p: Point, r: Rect): Point {
  return {
    x: Math.min(Math.max(p.x, r.x), r.x + r.w),
    y: Math.min(Math.max(p.y, r.y), r.y + r.h),
  };
}

/** Clamp a rectangle (e.g. a HUD pill) so it lies inside another rectangle. Oversized rects align to the top-left. */
export function clampRectInside(inner: Rect, outer: Rect): Rect {
  const x = Math.min(Math.max(inner.x, outer.x), Math.max(outer.x, outer.x + outer.w - inner.w));
  const y = Math.min(Math.max(inner.y, outer.y), Math.max(outer.y, outer.y + outer.h - inner.h));
  return { x, y, w: inner.w, h: inner.h };
}

// ------------------------------------------------------- floor / AR perspective

/**
 * Floor perspective for AR tracks laid on the living-room floor.
 * Shared by Jungle Dodge and Bouncy Hurdles kits: depth is linear in screen y.
 */
export interface FloorProjection {
  vanishingPoint: Point;
  /** Where tracks fade in, near the horizon. */
  farEdgeY: number;
  /** Bottom of the stage, closest to the camera. */
  nearEdgeY: number;
}

export const FLOOR: FloorProjection = {
  vanishingPoint: { x: 960, y: 560 },
  farEdgeY: 640,
  nearEdgeY: 1080,
};

/** The floor horizon guide: a horizontal line through the vanishing point. */
export const FLOOR_HORIZON_Y = FLOOR.vanishingPoint.y;

/**
 * Depth at screen y: 0 at the vanishing point (horizon), 1 at the near edge.
 * Unclamped above the horizon (negative) so callers can detect it.
 */
export function depthAtY(y: number, floor: FloorProjection = FLOOR): number {
  const span = floor.nearEdgeY - floor.vanishingPoint.y;
  if (span === 0) return 0;
  return (y - floor.vanishingPoint.y) / span;
}

/** Inverse of depthAtY. */
export function yAtDepth(depth: number, floor: FloorProjection = FLOOR): number {
  return floor.vanishingPoint.y + depth * (floor.nearEdgeY - floor.vanishingPoint.y);
}

/** Screen x at depth y of the floor line that passes through xNear at the near edge. */
export function perspectiveX(xNear: number, y: number, floor: FloorProjection = FLOOR): number {
  return floor.vanishingPoint.x + (xNear - floor.vanishingPoint.x) * depthAtY(y, floor);
}

/** Apparent scale of a floor object at screen y, relative to its size at the near edge. */
export function perspectiveScale(y: number, floor: FloorProjection = FLOOR): number {
  return Math.max(0, depthAtY(y, floor));
}

// ------------------------------------------------ camera frame -> stage mapping

/** How a camera frame is fitted into the 1920x1080 stage by object-fit: cover, mirrored. */
export interface CoverMapping {
  /** Stage pixels per source pixel. */
  scale: number;
  /** Stage x of the source frame's left edge before mirroring (negative when cropped). */
  offsetX: number;
  /** Stage y of the source frame's top edge (negative when cropped). */
  offsetY: number;
  mirrored: boolean;
  sourceWidth: number;
  sourceHeight: number;
}

/**
 * object-fit: cover mapping of a sourceWidth x sourceHeight camera frame onto the stage.
 * The frame is scaled to fill, centred, and cropped equally on the overflowing axis.
 */
export function coverMapping(sourceWidth: number, sourceHeight: number, mirrored = true): CoverMapping {
  const sw = Math.max(0, sourceWidth);
  const sh = Math.max(0, sourceHeight);
  const scale = sw === 0 || sh === 0 ? 0 : Math.max(DESIGN_WIDTH / sw, DESIGN_HEIGHT / sh);
  return {
    scale,
    offsetX: (DESIGN_WIDTH - sw * scale) / 2,
    offsetY: (DESIGN_HEIGHT - sh * scale) / 2,
    mirrored,
    sourceWidth: sw,
    sourceHeight: sh,
  };
}

/** Camera-frame pixel -> stage pixel (mirrored when the mapping is). */
export function videoPixelToStage(m: CoverMapping, x: number, y: number): Point {
  const sx = m.offsetX + x * m.scale;
  return { x: m.mirrored ? DESIGN_WIDTH - sx : sx, y: m.offsetY + y * m.scale };
}

/**
 * Normalised landmark (0..1 within the raw camera frame, as MediaPipe returns) -> stage pixel.
 * Mirroring happens here so later tracking code works in display coordinates.
 */
export function normalizedLandmarkToStage(m: CoverMapping, nx: number, ny: number): Point {
  return videoPixelToStage(m, nx * m.sourceWidth, ny * m.sourceHeight);
}
