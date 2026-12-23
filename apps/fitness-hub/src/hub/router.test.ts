import { describe, expect, it } from "vitest";
import { Router, parseHash, routeToHash, routesEqual, type HashHost, type Route } from "./router.ts";

describe("parseHash", () => {
  it("treats empty, # and #/ as the hub", () => {
    for (const h of ["", "#", "#/"]) expect(parseHash(h)).toEqual({ kind: "hub" });
  });
  it("parses the four game routes", () => {
    for (const g of ["obstacle-course", "hurdle-race", "relay", "kickball"] as const) {
      expect(parseHash("#/game/" + g)).toEqual({ kind: "game", game: g });
    }
  });
  it("allows a trailing slash, missing leading slash and mixed case", () => {
    expect(parseHash("#/game/relay/")).toEqual({ kind: "game", game: "relay" });
    expect(parseHash("#game/kickball")).toEqual({ kind: "game", game: "kickball" });
    expect(parseHash("#/Game/Hurdle-Race")).toEqual({ kind: "game", game: "hurdle-race" });
  });
  it("parses the leaderboard", () => {
    expect(parseHash("#/leaderboard")).toEqual({ kind: "leaderboard" });
  });
  it("ignores a query inside the hash", () => {
    expect(parseHash("#/leaderboard?x=1")).toEqual({ kind: "leaderboard" });
  });
  it("reports unknown paths as not-found", () => {
    expect(parseHash("#/game/bowling")).toEqual({ kind: "not-found", path: "/game/bowling" });
    expect(parseHash("#/game")).toEqual({ kind: "not-found", path: "/game" });
    expect(parseHash("#/settings")).toEqual({ kind: "not-found", path: "/settings" });
    expect(parseHash("#/game/relay/extra")).toEqual({ kind: "not-found", path: "/game/relay/extra" });
  });
});

describe("routeToHash", () => {
  it("round-trips canonical routes", () => {
    const routes: Route[] = [{ kind: "hub" }, { kind: "leaderboard" }, { kind: "game", game: "obstacle-course" }];
    for (const r of routes) expect(parseHash(routeToHash(r))).toEqual(r);
  });
  it("uses the documented hashes", () => {
    expect(routeToHash({ kind: "hub" })).toBe("#/");
    expect(routeToHash({ kind: "game", game: "kickball" })).toBe("#/game/kickball");
    expect(routeToHash({ kind: "leaderboard" })).toBe("#/leaderboard");
  });
});

describe("routesEqual", () => {
  it("compares by kind and game", () => {
    expect(routesEqual({ kind: "game", game: "relay" }, { kind: "game", game: "relay" })).toBe(true);
    expect(routesEqual({ kind: "game", game: "relay" }, { kind: "game", game: "kickball" })).toBe(false);
    expect(routesEqual({ kind: "hub" }, { kind: "leaderboard" })).toBe(false);
  });
});

class FakeHost implements HashHost {
  hash: string;
  private cbs: (() => void)[] = [];
  writes = 0;
  constructor(hash = "") { this.hash = hash; }
  getHash(): string { return this.hash; }
  setHash(h: string): void { this.writes++; this.hash = h; this.fire(); }
  onHashChange(cb: () => void): () => void {
    this.cbs.push(cb);
    return () => { this.cbs = this.cbs.filter((c) => c !== cb); };
  }
  /** Simulate the user pressing Back or typing a hash. */
  userSet(h: string): void { this.hash = h; this.fire(); }
  private fire(): void { for (const cb of [...this.cbs]) cb(); }
}

describe("Router", () => {
  it("reads the initial hash and emits it on start", () => {
    const host = new FakeHost("#/leaderboard");
    const r = new Router(host);
    const seen: Route[] = [];
    r.onChange((route) => seen.push(route));
    r.start();
    expect(r.route).toEqual({ kind: "leaderboard" });
    expect(seen).toEqual([{ kind: "leaderboard" }]);
  });

  it("navigates by writing the hash and notifies once", () => {
    const host = new FakeHost("");
    const r = new Router(host);
    r.start();
    const seen: Route[] = [];
    r.onChange((route) => seen.push(route));
    r.navigate({ kind: "game", game: "hurdle-race" });
    expect(host.hash).toBe("#/game/hurdle-race");
    expect(seen).toEqual([{ kind: "game", game: "hurdle-race" }]);
  });

  it("follows external hash changes such as Back", () => {
    const host = new FakeHost("#/game/relay");
    const r = new Router(host);
    r.start();
    host.userSet("#/");
    expect(r.route).toEqual({ kind: "hub" });
  });

  it("does not notify when the route does not change", () => {
    const host = new FakeHost("#/");
    const r = new Router(host);
    r.start();
    let n = 0;
    r.onChange(() => n++);
    host.userSet("#");
    r.navigate({ kind: "hub" });
    expect(n).toBe(0);
  });

  it("replace shows a route without writing the hash", () => {
    const host = new FakeHost("");
    const r = new Router(host);
    const seen: Route[] = [];
    r.onChange((route) => seen.push(route));
    r.replace({ kind: "game", game: "kickball" });
    expect(host.writes).toBe(0);
    expect(seen).toEqual([{ kind: "game", game: "kickball" }]);
  });

  it("stops listening after stop", () => {
    const host = new FakeHost("");
    const r = new Router(host);
    r.start();
    r.stop();
    host.userSet("#/leaderboard");
    expect(r.route).toEqual({ kind: "hub" });
  });
});
