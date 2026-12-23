import { Container, Graphics, type Texture } from "pixi.js";
import { DESIGN_HEIGHT, DESIGN_WIDTH } from "../stage/layout.ts";
import type { LeaderboardStore } from "../progression/leaderboard.ts";
import { RANKS, getRankForPoints } from "../progression/ranks.ts";
import { type Navigate } from "./hub-view.ts";
import { artButton, label, sprite, tappable, ESPRESSO } from "./hub-art.ts";
import { GAME_IDS, type GameId } from "./registry.ts";

const ICON: Record<GameId, string> = {
  "obstacle-course": "jungle_dodge",
  "hurdle-race": "bouncy_hurdles",
  relay: "pass_banana",
  kickball: "coconut_kick",
};

/**
 * Family League Leaderboard: family members ranked by lifetime Fit Points,
 * with rank medal and per-game bests. Local only; there are no online teams.
 */
export class LeaderboardView {
  readonly view = new Container();

  constructor(store: LeaderboardStore, navigate: Navigate, tex: Record<string, Texture>) {
    this.view.label = "leaderboard";
    this.view.addChild(new Graphics().rect(0, 0, DESIGN_WIDTH, DESIGN_HEIGHT).fill({ color: 0x18120e, alpha: 0.55 }));
    const panel = sprite(tex.hud_panel_leaderboard, 0, 0);
    panel.position.set(320, 70);
    this.view.addChild(panel);
    const title = label("FAMILY LEAGUE", 60, 0xffffff, true);
    title.position.set(960, 136);
    const sub = label("Family members ranked by total Fit Points", 30, 0x6b4a33, false, "'Fredoka', system-ui, sans-serif");
    sub.position.set(960, 218);
    this.view.addChild(title, sub);

    // Column headers
    const head = (t0: string, x: number, anchorRight = false) => {
      const t = label(t0, 20, 0x8a6a4a, false, "'Fredoka', system-ui, sans-serif");
      t.anchor.set(anchorRight ? 1 : 0.5, 0.5);
      t.position.set(x, 250);
      this.view.addChild(t);
    };
    head("BEST SCORES BY GAME", 1180);
    head("FIT POINTS", 1480, true);

    const rows = store.standings().slice(0, 6);
    rows.forEach((row, i) => {
      const y = 266 + i * 104;
      const c = new Container();
      const bg = sprite(tex.hud_row_leaderboard, 0, 0);
      bg.position.set(400, y);
      c.addChild(bg);
      if (row.isActive) {
        c.addChild(new Graphics().roundRect(400, y, 1120, 104, 30).fill({ color: 0xffc93c, alpha: 0.45 }).stroke({ width: 7, color: 0xd68c0a }));
      }
      const cy = y + 52;
      // position disc
      const colors = [0xf2b632, 0x9fb3c8, 0xd08a4a, 0xc9b8a0, 0xc9b8a0, 0xc9b8a0];
      c.addChild(new Graphics().circle(466, cy, 32).fill(colors[i] ?? 0xc9b8a0).stroke({ width: 5, color: ESPRESSO }));
      const pos = label(String(row.position), 34, 0xffffff, true);
      pos.position.set(466, cy);
      c.addChild(pos);
      const badge = sprite(tex["hud_badge_p" + row.player.avatar], 0.5, 0.45);
      badge.scale.set(0.5);
      badge.position.set(552, cy - 4);
      c.addChild(badge);
      const name = label(row.player.name, 38);
      name.anchor.set(0, 0.5);
      name.position.set(592, cy);
      c.addChild(name);
      if (row.isActive) {
        c.addChild(new Graphics().roundRect(770, cy - 22, 86, 44, 22).fill(0xff6f61).stroke({ width: 4, color: ESPRESSO }));
        const you = label("YOU", 24, 0xffffff, true);
        you.position.set(813, cy);
        c.addChild(you);
      }
      const medal = sprite(tex[getRankForPoints(row.totalFitPoints).badge], 0.5, 0.43);
      medal.scale.set(0.25);
      medal.position.set(912, cy - 14);
      c.addChild(medal);
      const rk = label(getRankForPoints(row.totalFitPoints).name, 18, 0x6b4a33, false, "'Fredoka', system-ui, sans-serif");
      rk.position.set(912, cy + 32);
      c.addChild(rk);
      GAME_IDS.forEach((g, k) => {
        const x = 1030 + k * 100;
        const ic = sprite(tex["icon_" + ICON[g]]);
        ic.scale.set(0.2);
        ic.position.set(x, cy - 20);
        c.addChild(ic);
        const b = row.bestScore[g];
        const t = label(b === undefined ? "-" : String(b), 28, b === undefined ? 0xa8927a : ESPRESSO);
        t.position.set(x, cy + 24);
        c.addChild(t);
      });
      const pts = label(String(row.totalFitPoints), 40, 0xe0661a);
      pts.anchor.set(1, 0.5);
      pts.position.set(1480, cy);
      c.addChild(pts);
      this.view.addChild(c);
    });
    void RANKS;

    const back = artButton(tex.hud_btn_secondary, "BACK TO HUB", false, () => navigate({ kind: "hub" }), 0.72);
    back.position.set(1824 - 152, 985);
    this.view.addChild(back);
  }
}

/** Family player picker modal: choose the active player, change preset name or avatar. No typing needed. */
export class PlayerPickerView {
  readonly view = new Container();

  constructor(store: LeaderboardStore, tex: Record<string, Texture>, onChange: () => void, onClose: () => void) {
    this.view.label = "player-picker";
    const dim = new Graphics().rect(0, 0, DESIGN_WIDTH, DESIGN_HEIGHT).fill({ color: 0x18120e, alpha: 0.6 });
    dim.eventMode = "static";
    this.view.addChild(dim);
    const panel = sprite(tex.hud_panel_leaderboard, 0, 0);
    panel.position.set(320, 70);
    this.view.addChild(panel);
    const title = label("WHO IS PLAYING?", 58, 0xffffff, true);
    title.position.set(960, 136);
    this.view.addChild(title);

    const players = store.players();
    const activeId = store.activePlayer().id;
    players.slice(0, 6).forEach((p, i) => {
      const y = 240 + i * 104;
      const row = new Container();
      const bg = sprite(tex.hud_row_leaderboard, 0, 0);
      bg.position.set(400, y);
      row.addChild(bg);
      if (p.id === activeId) row.addChild(new Graphics().roundRect(400, y, 1120, 104, 30).fill({ color: 0xffc93c, alpha: 0.45 }).stroke({ width: 7, color: 0xd68c0a }));
      const cy = y + 52;
      const badge = sprite(tex["hud_badge_p" + p.avatar], 0.5, 0.45);
      badge.scale.set(0.62);
      badge.position.set(470, cy - 4);
      row.addChild(badge);
      const name = label(p.name, 40);
      name.anchor.set(0, 0.5);
      name.position.set(524, cy);
      row.addChild(name);
      const st = store.statsFor(p.id);
      const info = label(getRankForPoints(st.totalFitPoints).name + "  ·  " + st.totalFitPoints + " Fit Points", 28, 0x6b4a33, false, "'Fredoka', system-ui, sans-serif");
      info.anchor.set(0, 0.5);
      info.position.set(524 + Math.max(160, name.width + 30), cy);
      row.addChild(info);

      // select area: left part of the row
      const pick = new Container();
      pick.position.set(400, y);
      tappable(pick, 800, 104, () => {
        store.setActivePlayer(p.id);
        onChange();
      }, false);
      row.addChild(pick);

      const mk = (text: string, x: number, fn: () => void) => {
        const b = new Container();
        b.position.set(x, cy);
        b.addChild(new Graphics().roundRect(-80, -32, 160, 64, 32).fill(0xfffaf0).stroke({ width: 5, color: ESPRESSO }));
        b.addChild(label(text, 26));
        tappable(b, 160, 64, fn);
        row.addChild(b);
      };
      mk("NAME ▸", 1250, () => {
        store.cycleName(p.id);
        onChange();
      });
      mk("AVATAR ▸", 1428, () => {
        store.cycleAvatar(p.id);
        onChange();
      });
      this.view.addChild(row);
    });

    if (players.length < 8) {
      const add = artButton(tex.hud_btn_primary, "ADD PLAYER", true, () => {
        store.addPlayer("Player " + (players.length + 1));
        onChange();
      }, 0.72);
      add.position.set(700, 905);
      this.view.addChild(add);
    }
    const done = artButton(tex.hud_btn_secondary, "DONE", false, onClose, 0.72);
    done.position.set(1220, 905);
    this.view.addChild(done);
  }
}
