/** Opus first; AAC only where Opus cannot be decoded. Loops use Opus when possible (no AAC padding gap). */
export function pickSource(id: string, _loop: boolean, opusSupported: boolean): string {
  return `/audio/${id}.${opusSupported ? "ogg" : "m4a"}`;
}

export function detectOpus(): boolean {
  if (typeof Audio === "undefined") return true;
  const a = new Audio();
  return a.canPlayType('audio/ogg; codecs="opus"') !== "";
}
