const RATIO = 16 / 9;

/** Largest 16:9 rectangle that fits the window, in CSS pixels. */
export function fit16x9(
  windowWidth: number,
  windowHeight: number,
): { width: number; height: number } {
  if (windowWidth <= 0 || windowHeight <= 0) return { width: 0, height: 0 };
  if (windowWidth / windowHeight > RATIO) {
    return {
      width: Math.round(windowHeight * RATIO),
      height: Math.round(windowHeight),
    };
  }
  return {
    width: Math.round(windowWidth),
    height: Math.round(windowWidth / RATIO),
  };
}
