import { Container, Graphics, Rectangle, Text, TextStyle } from "pixi.js";
import type { Banner } from "../boot.ts";
import type { Scene } from "../dev.ts";
import { ACTION_SAFE, DESIGN_HEIGHT, DESIGN_WIDTH } from "../stage/layout.ts";
import type { FitnessGameModule, GameId } from "./registry.ts";
import type { Route } from "./router.ts";

/**
 * Minimal placeholder chrome for F-1. The Designer's Monkey Moves kit
 * (/workspace/messy/art/fitness-hub/hub) replaces these shapes later; layout
 * follows its hub_home grid so the swap does not move anything.
 */

const FONT = "system-ui, -apple-system, Segoe UI, Roboto, sans-serif";
const ESPRESSO = 0x2d1b10;
const CREAM = 0xfffaf0;

/** Display names: route id stays generic; the card shows the Designer's locked name. */
export const DESIGN_NAMES: Record<GameId, string> = {
  "obstacle-course": "Jungle Dodge",
  "hurdle-race": "Bouncy Hurdles",
  relay: "Pass the Banana",
  kickball: "Coconut Kick",
};

const CARD_COLORS: Record<GameId, number> = {
  "obstacle-course": 0x4cbb5a,
  "hurdle-race": 0xff9a3c,
  relay: 0xffd93b,
  kickball: 0xc98a55,
};

/** hub_home.game_grid from ui-tunables.json. */
const CARD_W = 510;
const CARD_H = 290;
const CARD_POS: Record<GameId, [number, number]> = {
  "obstacle-course": [430, 306],
  "hurdle-race": [980, 306],
  relay: [430, 614],
  kickball: [980, 614],
};

function text(str: string, size: number, fill = ESPRESSO, weight: "700" | "400" = "700"): Text {
  const t = new Text({ text: str, style: new TextStyle({ fontFamily: FONT, fontSize: size, fontWeight: weight, fill, align: "center" }) });
  t.anchor.set(0.5);
  return t;
}

function outlinedText(str: string, size: number): Text {
  const t = new Text({
    text: str,
    style: new TextStyle({ fontFamily: FONT, fontSize: size, fontWeight: "700", fill: 0xfff6e3, stroke: { color: ESPRESSO, width: 8 }, align: "center" }),
  });
  t.anchor.set(0.5);
  return t;
}

function makeButton(label: string, w: number, h: number, onTap: () => void): Container {
  const c = new Container();
  c.addChild(new Graphics().roundRect(0, 0, w, h, h / 2).fill({ color: CREAM, alpha: 0.92 }).stroke({ width: 6, color: ESPRESSO }));
  const t = text(label, 34);
  t.position.set(w / 2, h / 2);
  c.addChild(t);
  c.eventMode = "static";
  c.cursor = "pointer";
  c.hitArea = new Rectangle(0, 0, w, h);
  c.on("pointertap", onTap);
  return c;
}

export type Navigate = (route: Route) => void;

/** Hub home: title, 2x2 game picker, leaderboard placeholder. */
export class HubView {
  readonly view = new Container();

  constructor(games: readonly FitnessGameModule[], navigate: Navigate) {
    this.view.label = "hub-home";
    // Light dim so cards stand out while the room stays visible (hub_home_dim_alpha 0.27).
    this.view.addChild(new Graphics().rect(0, 0, DESIGN_WIDTH, DESIGN_HEIGHT).fill({ color: 0x18120e, alpha: 0.27 }));

    const title = outlinedText("Monkey Moves", 96);
    title.position.set(DESIGN_WIDTH / 2, 170);
    this.view.addChild(title);

    for (const g of games) {
      const [x, y] = CARD_POS[g.id];
      const card = new Container();
      card.label = "card-" + g.id;
      card.position.set(x, y);
      card.addChild(new Graphics().roundRect(0, 0, CARD_W, CARD_H, 28).fill({ color: CREAM, alpha: 0.92 }).stroke({ width: 7, color: ESPRESSO }));
      card.addChild(new Graphics().roundRect(12, 12, CARD_W - 24, 84, 18).fill(CARD_COLORS[g.id]));
      const name = text(DESIGN_NAMES[g.id], 44);
      name.position.set(CARD_W / 2, 54);
      card.addChild(name);
      const generic = text(g.title, 30, 0x7a5638, "400");
      generic.position.set(CARD_W / 2, 150);
      card.addChild(generic);
      const status = text(g.status === "ready" ? "Play" : "Coming soon", 30, g.status === "ready" ? 0x2e8b3e : 0x7a5638);
      status.position.set(CARD_W / 2, 215);
      card.addChild(status);
      card.eventMode = "static";
      card.cursor = "pointer";
      card.hitArea = new Rectangle(0, 0, CARD_W, CARD_H);
      card.on("pointertap", () => navigate({ kind: "game", game: g.id }));
      this.view.addChild(card);
    }

    const lb = makeButton("Family League Leaderboard", 560, 76, () => navigate({ kind: "leaderboard" }));
    lb.position.set((DESIGN_WIDTH - 560) / 2, ACTION_SAFE.y + ACTION_SAFE.h - 80);
    this.view.addChild(lb);
  }
}

/** Placeholder for a game route until that game's tickets land. */
export class GamePlaceholderView {
  readonly view = new Container();

  constructor(mod: FitnessGameModule, scene: Scene | null, navigate: Navigate) {
    this.view.label = "game-" + mod.id;
    const panel = new Graphics().roundRect(-520, -230, 1040, 460, 40).fill({ color: CREAM, alpha: 0.92 }).stroke({ width: 8, color: ESPRESSO });
    this.view.addChild(panel);
    const name = text(DESIGN_NAMES[mod.id], 80);
    name.position.set(0, -120);
    const generic = text(mod.title, 40, 0x7a5638, "400");
    generic.position.set(0, -40);
    const status = text(mod.status === "ready" ? "Ready" : "Coming soon", 44);
    status.position.set(0, 30);
    this.view.addChild(name, generic, status);
    if (scene) {
      const s = text("scene: " + scene, 30, 0x7a5638, "400");
      s.position.set(0, 90);
      this.view.addChild(s);
    }
    const back = makeButton("Back to hub", 360, 76, () => navigate({ kind: "hub" }));
    back.position.set(-180, 130);
    this.view.addChild(back);
    this.view.position.set(DESIGN_WIDTH / 2, DESIGN_HEIGHT / 2);
  }
}

/** Leaderboard placeholder until the Fit Points / leaderboard ticket lands. */
export class LeaderboardPlaceholderView {
  readonly view = new Container();

  constructor(navigate: Navigate) {
    this.view.label = "leaderboard";
    this.view.addChild(new Graphics().rect(0, 0, DESIGN_WIDTH, DESIGN_HEIGHT).fill({ color: 0x18120e, alpha: 0.55 }));
    const panel = new Graphics().roundRect(320, 70, 1280, 900, 40).fill({ color: CREAM, alpha: 0.92 }).stroke({ width: 8, color: ESPRESSO });
    this.view.addChild(panel);
    const title = text("Family League Leaderboard", 72);
    title.position.set(DESIGN_WIDTH / 2, 200);
    const note = text("Coming soon", 44, 0x7a5638, "400");
    note.position.set(DESIGN_WIDTH / 2, 520);
    this.view.addChild(title, note);
    const back = makeButton("Back to hub", 360, 76, () => navigate({ kind: "hub" }));
    back.position.set(DESIGN_WIDTH / 2 - 180, 860);
    this.view.addChild(back);
  }
}

/** Unknown hash. */
export class NotFoundView {
  readonly view = new Container();

  constructor(path: string, navigate: Navigate) {
    this.view.label = "not-found";
    const panel = new Graphics().roundRect(460, 300, 1000, 480, 40).fill({ color: CREAM, alpha: 0.92 }).stroke({ width: 8, color: ESPRESSO });
    this.view.addChild(panel);
    const title = text("Page not found", 72);
    title.position.set(DESIGN_WIDTH / 2, 420);
    const p = text(path, 36, 0x7a5638, "400");
    p.position.set(DESIGN_WIDTH / 2, 510);
    this.view.addChild(title, p);
    const back = makeButton("Back to hub", 360, 76, () => navigate({ kind: "hub" }));
    back.position.set(DESIGN_WIDTH / 2 - 180, 620);
    this.view.addChild(back);
  }
}

/** Camera problem banner, centred over the stage. */
export class CameraBannerView {
  readonly view = new Container();

  constructor(banner: Banner) {
    const w = 1100;
    const h = banner.hint ? 380 : 320;
    this.view.addChild(new Graphics().roundRect(-w / 2, -h / 2, w, h, 36).fill({ color: CREAM, alpha: 0.97 }).stroke({ width: 6, color: 0xd9534f }));
    const title = text(banner.title, 60, 0xb23a36);
    title.position.set(0, -h / 2 + 80);
    const body = text(banner.lines.join("\n"), 44, 0x2b2b2b, "400");
    body.anchor.set(0.5, 0);
    body.position.set(0, -h / 2 + 130);
    this.view.addChild(title, body);
    if (banner.hint) {
      const hint = text(banner.hint, 32, 0x5a5a5a, "400");
      hint.position.set(0, h / 2 - 50);
      this.view.addChild(hint);
    }
    this.view.position.set(DESIGN_WIDTH / 2, DESIGN_HEIGHT / 2);
  }
}

/** ?debug=1 status readout. */
export class StatusPanel {
  readonly view = new Text({
    text: "",
    style: new TextStyle({ fontFamily: "ui-monospace, Menlo, monospace", fontSize: 24, fill: 0xffffff, stroke: { color: 0x000000, width: 4 }, lineHeight: 32 }),
  });

  constructor() {
    // Bottom-left of the action-safe area, clear of the guide labels along the top and horizon.
    this.view.position.set(ACTION_SAFE.x + 12, ACTION_SAFE.y + ACTION_SAFE.h - 180);
  }

  set(lines: string[]): void {
    this.view.text = lines.join("\n");
  }
}
