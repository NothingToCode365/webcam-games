import type { GameId } from "./registry.ts";
import { GAME_IDS } from "./registry.ts";

/** Every screen the hub can show, derived from the URL hash. */
export type Route =
  | { kind: "hub" }
  | { kind: "game"; game: GameId }
  | { kind: "leaderboard" }
  | { kind: "not-found"; path: string };

export const HUB_ROUTE: Route = { kind: "hub" };

function isGameId(s: string): s is GameId {
  return (GAME_IDS as readonly string[]).includes(s);
}

/**
 * Parse a location hash.
 *   "", "#", "#/"            -> hub
 *   "#/game/<id>"            -> game (trailing slash allowed)
 *   "#/leaderboard"          -> leaderboard
 *   anything else            -> not-found
 * Case-insensitive; query strings inside the hash are ignored.
 */
export function parseHash(hash: string): Route {
  let h = hash.startsWith("#") ? hash.slice(1) : hash;
  const q = h.indexOf("?");
  if (q >= 0) h = h.slice(0, q);
  const parts = h.split("/").filter((p) => p.length > 0).map((p) => p.toLowerCase());
  if (parts.length === 0) return HUB_ROUTE;
  if (parts.length === 1 && parts[0] === "leaderboard") return { kind: "leaderboard" };
  if (parts.length === 2 && parts[0] === "game" && isGameId(parts[1])) return { kind: "game", game: parts[1] };
  return { kind: "not-found", path: "/" + parts.join("/") };
}

/** Canonical hash for a route. not-found maps back to the hub. */
export function routeToHash(route: Route): string {
  switch (route.kind) {
    case "game":
      return "#/game/" + route.game;
    case "leaderboard":
      return "#/leaderboard";
    default:
      return "#/";
  }
}

export function routesEqual(a: Route, b: Route): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === "game" && b.kind === "game") return a.game === b.game;
  if (a.kind === "not-found" && b.kind === "not-found") return a.path === b.path;
  return true;
}

/** Minimal view of window.location / hashchange so the router is testable in node. */
export interface HashHost {
  getHash(): string;
  setHash(hash: string): void;
  /** Subscribe to hash changes; returns an unsubscribe function. */
  onHashChange(cb: () => void): () => void;
}

export type RouteListener = (route: Route, previous: Route | null) => void;

/** Hash router: reads the hash, notifies listeners on change, and navigates by writing the hash. */
export class Router {
  private current: Route;
  private readonly listeners: RouteListener[] = [];
  private unsubscribe: (() => void) | null = null;
  private readonly host: HashHost;

  constructor(host: HashHost) {
    this.host = host;
    this.current = parseHash(host.getHash());
  }

  get route(): Route {
    return this.current;
  }

  /** Start listening to hash changes and emit the initial route. */
  start(): void {
    if (!this.unsubscribe) {
      this.unsubscribe = this.host.onHashChange(() => this.sync());
    }
    this.emit(null);
  }

  stop(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
  }

  onChange(cb: RouteListener): void {
    this.listeners.push(cb);
  }

  /** Navigate to a route. Writes the hash; the resulting change event updates listeners. */
  navigate(route: Route): void {
    const target = routeToHash(route);
    if (this.host.getHash() !== target) this.host.setHash(target);
    this.sync();
  }

  /** Replace the current route without adding history (used for ?game / ?scene deep links). */
  replace(route: Route): void {
    this.current = route;
    this.emit(null);
  }

  private sync(): void {
    const next = parseHash(this.host.getHash());
    if (routesEqual(next, this.current)) return;
    const prev = this.current;
    this.current = next;
    this.emit(prev);
  }

  private emit(previous: Route | null): void {
    for (const cb of this.listeners) cb(this.current, previous);
  }
}

/** HashHost backed by a browser window. */
export function windowHashHost(win: Window): HashHost {
  return {
    getHash: () => win.location.hash,
    setHash: (hash) => {
      win.location.hash = hash;
    },
    onHashChange: (cb) => {
      win.addEventListener("hashchange", cb);
      return () => win.removeEventListener("hashchange", cb);
    },
  };
}
