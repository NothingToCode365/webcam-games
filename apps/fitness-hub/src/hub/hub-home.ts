import { Container, Graphics, type Texture } from "pixi.js";
import { DESIGN_HEIGHT, DESIGN_WIDTH } from "../stage/layout.ts";
import type { LeaderboardStore } from "../progression/leaderboard.ts";
import { getRankProgress, RANKS } from "../progression/ranks.ts";
import { DESIGN_NAMES, type Navigate } from "./hub-view.ts";
import { artButton, label, loadHubArt, progressBar, sprite, tappable, ESPRESSO } from "./hub-art.ts";
import type { FitnessGameModule, GameId } from "./registry.ts";

const CARD_KEY: Record<GameId, string> = {
  "obstacle-course": "jungle_dodge",
  "hurdle-race": "bouncy_hurdles",
  relay: "pass_banana",
  kickball: "coconut_kick",
};
const TAGLINE: Record<GameId, string> = {
  "obstacle-course": "Duck & dodge!",
  "hurdle-race": "Jump the hurdles!",
  relay: "Team relay fun",
  kickball: "Kick the coconuts!",
};
const CARD_POS: Record<GameId, [number, number]> = {
  "obstacle-course": [430, 306],
  "hurdle-race": [980, 306],
  relay: [430, 614],
  kickball: [980, 614],
};
const CARD_SCALE = 0.88;
const CARD_W = 580 * CARD_SCALE;
const CARD_H = 330 * CARD_SCALE;

export interface HubHomeActions {
  openPlayers(): void;
}

/** Monkey Moves hub home with Designer's kit: logo, 2x2 cards, rank pill, player picker, leaderboard button. */
export class HubHomeView {
  readonly view = new Container();

  constructor(games: readonly FitnessGameModule[], navigate: Navigate, store: LeaderboardStore, tex: Record<string, Texture>, actions: HubHomeActions) {
    this.view.label = "hub-home";
    this.view.addChild(new Graphics().rect(0, 0, DESIGN_WIDTH, DESIGN_HEIGHT).fill({ color: 0x18120e, alpha: 0.27 }));

    // Logo (tunables: centre 960,160, scale 0.66)
    if (tex.logo_monkey_moves) {
      const logo = sprite(tex.logo_monkey_moves);
      logo.scale.set(0.66);
      logo.position.set(960, 160);
      this.view.addChild(logo);
    } else {
      const t = label("Monkey Moves", 96, 0xfff6e3, true);
      t.position.set(960, 160);
      this.view.addChild(t);
    }

    // Home pill (decorative on hub home, matching the mock)
    if (tex.hud_pill_back) {
      const p = sprite(tex.hud_pill_back, 0, 0);
      p.position.set(96, 56);
      const t = label("HOME", 32, 0xfff6e3);
      t.position.set(96 + 130, 56 + 50);
      this.view.addChild(p, t);
    }

    // Rank pill top-right: active player medal + rank + Fit Points
    const active = store.activePlayer();
    const stats = store.statsFor(active.id);
    const prog = getRankProgress(stats.totalFitPoints);
    const pill = new Container();
    pill.position.set(1390, 60);
    pill.addChild(new Graphics().roundRect(0, 0, 434, 86, 43).fill({ color: 0xfffaf0, alpha: 0.94 }).stroke({ width: 6, color: ESPRESSO }));
    if (tex[prog.rank.badge]) {
      const m = sprite(tex[prog.rank.badge], 0.5, 0.43);
      m.scale.set(0.36);
      m.position.set(52, 40);
      pill.addChild(m);
    }
    const rankName = label(prog.rank.name.toUpperCase(), 28);
    rankName.anchor.set(0, 0.5);
    rankName.position.set(92, 44);
    pill.addChild(rankName);
    if (tex.icon_fit_points) {
      const f = sprite(tex.icon_fit_points);
      f.scale.set(0.36);
      f.position.set(330, 44);
      pill.addChild(f);
    }
    const pts = label(String(stats.totalFitPoints), 34, 0xe0661a);
    pts.position.set(385, 44);
    pill.addChild(pts);
    tappable(pill, 434, 86, () => navigate({ kind: "leaderboard" }), false);
    this.view.addChild(pill);
    // progress to next rank under the pill
    const bar = progressBar(300, 18, prog.fraction);
    bar.position.set(1456, 154);
    this.view.addChild(bar);
    const nextText = label(prog.atMaxRank ? "Top rank!" : prog.pointsToNext + " to " + prog.next!.name, 22, 0xfff6e3, true);
    nextText.position.set(1606, 192);
    this.view.addChild(nextText);

    // Game cards
    for (const g of games) {
      const [x, y] = CARD_POS[g.id];
      const key = CARD_KEY[g.id];
      const card = new Container();
      card.label = "card-" + g.id;
      card.position.set(x, y);
      const frame = sprite(tex["card_game_" + key], 0, 0);
      frame.scale.set(CARD_SCALE);
      card.addChild(frame);
      const title = label(DESIGN_NAMES[g.id].toUpperCase(), 42, 0xffffff, true);
      title.position.set(CARD_W / 2, 44);
      card.addChild(title);
      const icon = sprite(tex["icon_" + key]);
      icon.scale.set(0.62);
      icon.position.set(128, 180);
      card.addChild(icon);
      const tag = label(TAGLINE[g.id], 30, 0x4a3322, false, "'Fredoka', system-ui, sans-serif");
      tag.anchor.set(0, 0.5);
      tag.position.set(222, 160);
      card.addChild(tag);
      const ready = g.status === "ready";
      const sub = label(ready ? "1-4 players  ·  PLAY" : "1-4 players  ·  Coming soon", 24, ready ? 0x2e8b3e : 0x8a6a4a, false, "'Fredoka', system-ui, sans-serif");
      sub.anchor.set(0, 0.5);
      sub.position.set(222, 204);
      card.addChild(sub);
      if (!ready) card.alpha = 0.92;
      if (ready) {
        card.addChild(new Graphics().roundRect(-6, -6, CARD_W + 12, CARD_H + 12, 34).stroke({ width: 8, color: 0xffd64a }));
      }
      tappable(card, CARD_W, CARD_H, () => navigate({ kind: "game", game: g.id }), false);
      this.view.addChild(card);
    }

    // Footer: active player picker (bottom-left) and leaderboard button (bottom-centre)
    const picker = new Container();
    picker.position.set(96, 940);
    picker.addChild(new Graphics().roundRect(0, 0, 470, 90, 45).fill({ color: 0xfffaf0, alpha: 0.94 }).stroke({ width: 6, color: ESPRESSO }));
    const badge = sprite(tex["hud_badge_p" + active.avatar], 0.5, 0.45);
    badge.scale.set(0.56);
    badge.position.set(56, 42);
    picker.addChild(badge);
    const who = label(active.name, 34);
    who.anchor.set(0, 0.5);
    who.position.set(104, 46);
    picker.addChild(who);
    const change = label("CHANGE ▸", 24, 0x8a6a4a, false, "'Fredoka', system-ui, sans-serif");
    change.anchor.set(1, 0.5);
    change.position.set(446, 46);
    picker.addChild(change);
    tappable(picker, 470, 90, actions.openPlayers, false);
    this.view.addChild(picker);

    const lb = artButton(tex.hud_btn_secondary, "FAMILY LEAGUE", false, () => navigate({ kind: "leaderboard" }), 0.8);
    lb.position.set(1824 - 168, 985);
    this.view.addChild(lb);
  }
}

export { RANKS, loadHubArt };
