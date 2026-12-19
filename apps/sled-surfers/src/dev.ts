export interface DevOptions {
  keyboard: boolean;
  fixture: boolean;
  debug: boolean;
  autostart: boolean;
  scene: string | null;
}

/** Dev-only URL flags. Ignored in production builds. */
export function devOptions(search: string, dev: boolean): DevOptions {
  const q = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  if (!dev) return { keyboard: false, fixture: false, debug: q.get("debug") === "1", autostart: false, scene: null };
  return {
    keyboard: q.get("input") === "keyboard",
    fixture: q.get("pose") === "fixture",
    debug: q.get("debug") === "1",
    autostart: q.get("autostart") === "1",
    scene: q.get("scene"),
  };
}
