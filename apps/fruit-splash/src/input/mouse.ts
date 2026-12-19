import { insideStage, screenToStage, type Point, type StageLayout } from "../layout.ts";

export interface PointerSample extends Point {
  /** performance.now() timestamp, for velocity in FS-2. */
  t: number;
  /** Inside the 1920x1080 frame. */
  inside: boolean;
}

export interface PointerState {
  /** Latest position in logical stage coordinates, or null before the first move. */
  position: PointerSample | null;
  /** True while a mouse button or touch is held (a "swipe" for desktop testing). */
  down: boolean;
  /** True while the pointer is over the canvas. */
  hovering: boolean;
}

/**
 * Tracks pointer position in 1920x1080 logical coordinates.
 * Pure state: DOM listeners live in attachMouse().
 */
export class MousePointer {
  private layout: StageLayout;
  private canvasLeft = 0;
  private canvasTop = 0;
  private state: PointerState = { position: null, down: false, hovering: false };

  constructor(layout: StageLayout) {
    this.layout = layout;
  }

  setLayout(layout: StageLayout, canvasLeft = this.canvasLeft, canvasTop = this.canvasTop): void {
    this.layout = layout;
    this.canvasLeft = canvasLeft;
    this.canvasTop = canvasTop;
    if (this.state.position) {
      const p = this.state.position;
      this.state.position = { ...p, inside: insideStage(p) };
    }
  }

  /** clientX/clientY are viewport coordinates from the pointer event. */
  move(clientX: number, clientY: number, t: number): PointerSample {
    const p = screenToStage(this.layout, clientX - this.canvasLeft, clientY - this.canvasTop);
    const sample: PointerSample = { x: p.x, y: p.y, t, inside: insideStage(p) };
    this.state.position = sample;
    this.state.hovering = true;
    return sample;
  }

  press(clientX: number, clientY: number, t: number): PointerSample {
    const s = this.move(clientX, clientY, t);
    this.state.down = true;
    return s;
  }

  release(): void {
    this.state.down = false;
  }

  leave(): void {
    this.state.hovering = false;
    this.state.down = false;
  }

  snapshot(): PointerState {
    return { ...this.state, position: this.state.position ? { ...this.state.position } : null };
  }
}

/** Wires DOM pointer events on the canvas to a MousePointer. Returns a detach function. */
export function attachMouse(canvas: HTMLCanvasElement, pointer: MousePointer, getLayout: () => StageLayout): () => void {
  const sync = (): void => {
    const r = canvas.getBoundingClientRect();
    pointer.setLayout(getLayout(), r.left, r.top);
  };
  sync();
  const onMove = (e: PointerEvent): void => { sync(); pointer.move(e.clientX, e.clientY, e.timeStamp); };
  const onDown = (e: PointerEvent): void => {
    sync();
    pointer.press(e.clientX, e.clientY, e.timeStamp);
    try { canvas.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
  };
  const onUp = (): void => pointer.release();
  const onLeave = (): void => pointer.leave();
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerdown", onDown);
  window.addEventListener("pointerup", onUp);
  canvas.addEventListener("pointercancel", onUp);
  canvas.addEventListener("pointerleave", onLeave);
  return () => {
    canvas.removeEventListener("pointermove", onMove);
    canvas.removeEventListener("pointerdown", onDown);
    window.removeEventListener("pointerup", onUp);
    canvas.removeEventListener("pointercancel", onUp);
    canvas.removeEventListener("pointerleave", onLeave);
  };
}
