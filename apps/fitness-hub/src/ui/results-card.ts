import { Container, Graphics, type Texture } from "pixi.js";
import { getRankProgress, RANKS } from "../progression/ranks.ts";
import { artButton, label, sprite, ESPRESSO } from "../hub/hub-art.ts";

export interface ResultsTile {
  label: string;
  value: string;
  tint?: number;
  color?: number;
}

export interface ResultsCardData {
  gameName: string;
  timeText?: string;
  tiles: ResultsTile[];
  fitPoints: number;
  /** Lifetime total BEFORE this round. */
  totalBefore: number;
  /** Lifetime total AFTER this round (equals before when the round was not saved). */
  totalAfter: number;
  rankedUp?: boolean;
  newPersonalBest?: boolean;
  playerName?: string;
  /** Lifetime total shown under the earned Fit Points (defaults to totalAfter). */
  lifetimeTotal?: number;
}

export interface ResultsCardActions {
  playAgain(): void;
  secondary(): void;
  secondaryLabel?: string;
  /** Optional third button (e.g. BACK TO HUB). */
  tertiary?(): void;
  tertiaryLabel?: string;
}

/**
 * Shared Monkey Moves results card (Designer's hud_panel_results layout):
 * header, game/time row, up to 3 stat tiles, Total Fit Points bar, Rank Ladder
 * progress from lifetime totals, PLAY AGAIN + secondary button.
 * Games fill in data; OC-3 and later games reuse this unchanged.
 */
export class ResultsCard {
  readonly view = new Container();

  constructor(tex: Record<string, Texture>, data: ResultsCardData, actions: ResultsCardActions) {
    this.view.label = "results-card";
    const v = this.view;
    const panel = sprite(tex.hud_panel_results);
    panel.position.set(960, 560);
    v.addChild(panel);

    const header = label("CHALLENGE COMPLETE!", 58, 0xffffff, true);
    header.position.set(960, 220);
    v.addChild(header);

    const game = label(data.gameName.toUpperCase(), 44, 0x6b4a33, false);
    game.anchor.set(0, 0.5);
    game.position.set(520, 312);
    v.addChild(game);
    if (data.playerName) {
      const who = label(data.playerName, 30, 0x8a6a4a, false, "'Fredoka', system-ui, sans-serif");
      who.anchor.set(0, 0.5);
      who.position.set(520 + game.width + 24, 316);
      v.addChild(who);
    }
    if (data.timeText) {
      v.addChild(new Graphics().roundRect(1190, 282, 210, 60, 30).fill(0x18120e));
      const t = label("TIME " + data.timeText, 30, 0xfff6e3);
      t.position.set(1295, 313);
      v.addChild(t);
    }

    const tints = [0xe3f3df, 0xdfeefb, 0xfdf0d8];
    const colors = [0x3a8f3a, 0x2b6fa8, 0xc07a1a];
    data.tiles.slice(0, 3).forEach((tile, i) => {
      const x = 530 + i * 300;
      v.addChild(new Graphics().roundRect(x, 382, 280, 140, 24).fill(tile.tint ?? tints[i]!).stroke({ width: 5, color: ESPRESSO }));
      const l = label(tile.label.toUpperCase(), 26, 0x6b4a33, false, "'Fredoka', system-ui, sans-serif");
      l.position.set(x + 140, 420);
      const val = label(tile.value, 64, tile.color ?? colors[i]!);
      val.position.set(x + 140, 476);
      v.addChild(l, val);
    });

    v.addChild(new Graphics().roundRect(530, 544, 880, 126, 28).fill({ color: 0xfff4dc, alpha: 0.95 }).stroke({ width: 6, color: ESPRESSO }));
    if (tex.icon_fit_points) {
      const icon = sprite(tex.icon_fit_points);
      icon.scale.set(0.72);
      icon.position.set(610, 607);
      v.addChild(icon);
    }
    const tl = label("FIT POINTS EARNED", 42);
    tl.anchor.set(0, 0.5);
    tl.position.set(680, 608);
    const tv = label("+" + data.fitPoints + " FP", 64, 0xe0661a);
    tv.anchor.set(1, 0.5);
    tv.position.set(1370, 608);
    v.addChild(tl, tv);
    const life = label("Lifetime total: " + (data.lifetimeTotal ?? data.totalAfter) + " Fit Points", 26, 0x6b4a33, false, "'Fredoka', system-ui, sans-serif");
    life.anchor.set(0, 0.5);
    life.position.set(680, 648);
    v.addChild(life);

    // Rank progress on lifetime totals
    const prog = getRankProgress(data.totalAfter);
    const from = sprite(tex[prog.rank.badge], 0.5, 0.43);
    from.scale.set(0.5);
    from.position.set(570, 756);
    v.addChild(from);
    const fromName = label(prog.rank.name.toUpperCase(), 24, 0x6b4a33, false, "'Fredoka', system-ui, sans-serif");
    fromName.position.set(570, 826);
    v.addChild(fromName);
    const bx = 670, by = 730, bw = 580, bh = 52;
    v.addChild(new Graphics().roundRect(bx, by, bw, bh, bh / 2).fill(0xe9dcc4).stroke({ width: 6, color: ESPRESSO }));
    if (prog.fraction > 0) {
      v.addChild(new Graphics().roundRect(bx + 5, by + 5, Math.max(bh - 10, (bw - 10) * prog.fraction), bh - 10, (bh - 10) / 2).fill(0xffb72b));
    }
    const inText = prog.atMaxRank ? String(prog.totalFitPoints) : prog.totalFitPoints + " / " + prog.next!.threshold;
    const bt = label(inText, 30);
    bt.position.set(bx + bw / 2, by + bh / 2 + 2);
    v.addChild(bt);
    if (prog.next) {
      const to = sprite(tex[prog.next.badge], 0.5, 0.43);
      to.scale.set(0.5);
      to.position.set(1350, 756);
      const toName = label(prog.next.name.toUpperCase(), 24, 0x6b4a33, false, "'Fredoka', system-ui, sans-serif");
      toName.position.set(1350, 826);
      v.addChild(to, toName);
    }
    const caption = data.rankedUp
      ? "RANK UP! Welcome to " + prog.rank.name + "!"
      : prog.atMaxRank
        ? "Top rank reached!"
        : prog.pointsToNext + " Fit Points to " + prog.next!.name + "!";
    const cap = label(caption, 28, data.rankedUp ? 0x2e8b3e : 0x6b4a33, false, "'Fredoka', system-ui, sans-serif");
    cap.position.set(960, 812);
    v.addChild(cap);
    if (data.newPersonalBest) {
      const badge = new Container();
      badge.position.set(660, 352);
      badge.rotation = -0.12;
      badge.addChild(new Graphics().roundRect(-92, -24, 184, 48, 24).fill(0xff6f61).stroke({ width: 5, color: ESPRESSO }));
      badge.addChild(label("NEW BEST!", 26, 0xffffff, true));
      v.addChild(badge);
    }

    if (actions.tertiary) {
      const again = artButton(tex.hud_btn_primary, "PLAY AGAIN", true, actions.playAgain, 0.7);
      again.position.set(610, 932);
      const sec = artButton(tex.hud_btn_secondary, actions.secondaryLabel ?? "LEADERBOARD", false, actions.secondary, 0.7);
      sec.position.set(960, 932);
      const ter = artButton(tex.hud_btn_secondary, actions.tertiaryLabel ?? "BACK TO HUB", false, actions.tertiary, 0.7);
      ter.position.set(1310, 932);
      v.addChild(again, sec, ter);
    } else {
      const again = artButton(tex.hud_btn_primary, "PLAY AGAIN", true, actions.playAgain);
      again.position.set(730, 932);
      const sec = artButton(tex.hud_btn_secondary, actions.secondaryLabel ?? "LEADERBOARD", false, actions.secondary);
      sec.position.set(1190, 932);
      v.addChild(again, sec);
    }
    if (data.rankedUp) {
      // Rank-up highlight: gold ring behind the current rank medal.
      const ring = new Graphics().circle(570, 756, 70).stroke({ width: 10, color: 0xffd64a, alpha: 0.95 });
      v.addChildAt(ring, v.getChildIndex(from));
    }
    void RANKS;
  }

  destroy(): void {
    this.view.destroy({ children: true });
  }
}
