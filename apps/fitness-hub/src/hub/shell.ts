import { Container } from "pixi.js";
import type { InputMode, Scene } from "../dev.ts";
import type { StageLayers } from "../stage/ar-stage.ts";
import { GamePlaceholderView, HubView, LeaderboardPlaceholderView, NotFoundView, type Navigate } from "./hub-view.ts";
import type { Difficulty, FitnessGameModule, GameRegistry } from "./registry.ts";
import type { AudioDirector } from "../audio/director.ts";
import type { RoundFlow } from "../game/round-flow.ts";
import type { StagePose } from "../tracking/types.ts";
import type { Route } from "./router.ts";
import type { Texture } from "pixi.js";
import type { LeaderboardStore } from "../progression/leaderboard.ts";
import { HubHomeView } from "./hub-home.ts";
import { LeaderboardView, PlayerPickerView } from "./leaderboardView.ts";
import { loadHubArt } from "./hub-art.ts";
import { loadFonts } from "../games/jungle-dodge/renderer.ts";

export interface ShellOptions {
  layers: StageLayers;
  registry: GameRegistry;
  input: InputMode;
  scene: Scene | null;
  debug: boolean;
  navigate: Navigate;
  flow?: () => RoundFlow | null;
  audio?: AudioDirector;
  pose?: () => StagePose | null;
  poses?: () => { p1: StagePose | null; p2: StagePose | null };
  getDifficulty?: () => Difficulty;
  setDifficulty?: (d: Difficulty) => void;
  progression?: LeaderboardStore;
}

/**
 * Mounts the view for the current route into layers.view and unmounts the
 * previous one. Game routes go through the FitnessGameModule lifecycle.
 */
export class HubShell {
  private mounted: FitnessGameModule | null = null;
  private mountRoot: Container | null = null;
  private plainView: Container | null = null;
  private currentRoute: Route | null = null;
  private token = 0;
  private readonly opts: ShellOptions;

  constructor(opts: ShellOptions) {
    this.opts = opts;
  }

  get route(): Route | null {
    return this.currentRoute;
  }

  get mountedGame(): FitnessGameModule | null {
    return this.mounted;
  }

  async show(route: Route): Promise<void> {
    const myToken = ++this.token;
    this.unmountCurrent();
    this.currentRoute = route;
    const { layers, registry, navigate } = this.opts;

    if (route.kind === "game") {
      const mod = registry.get(route.game);
      const root = new Container();
      root.label = "mount-" + route.game;
      layers.view.addChild(root);
      this.mountRoot = root;
      if (!mod) {
        const nf = new NotFoundView("#/game/" + route.game, navigate);
        root.addChild(nf.view);
        this.plainView = nf.view;
        return;
      }
      this.mounted = mod;
      await mod.mount({
        root,
        layers,
        input: this.opts.input,
        scene: this.opts.scene,
        debug: this.opts.debug,
        exit: () => navigate({ kind: "hub" }),
        flow: this.opts.flow,
        audio: this.opts.audio,
        pose: this.opts.pose,
        poses: this.opts.poses ?? (() => ({ p1: this.opts.pose?.() ?? null, p2: null })),
        difficulty: this.opts.getDifficulty?.() ?? "toddler_easy",
        setDifficulty: this.opts.setDifficulty,
        progression: this.opts.progression,
      });
      // A newer route arrived while mounting: this mount is stale.
      if (myToken !== this.token && this.mounted !== mod) mod.unmount();
      return;
    }

    let view: Container;
    // ?scene=calibrate shows the bare AR stage so the calibration overlay is visible (F-2 debug scene).
    if (route.kind === "hub" && this.opts.scene === "calibrate") view = new Container();
    else if ((route.kind === "hub" || route.kind === "leaderboard") && this.opts.progression) {
      const [tex] = await Promise.all([loadHubArt(), loadFonts()]);
      if (myToken !== this.token) return;
      view = route.kind === "hub" ? this.hubHome(tex) : new LeaderboardView(this.opts.progression, navigate, tex).view;
    }
    else if (route.kind === "hub") view = new HubView(registry.list(), navigate).view;
    else if (route.kind === "leaderboard") view = new LeaderboardPlaceholderView(navigate).view;
    else view = new NotFoundView(route.path, navigate).view;
    layers.view.addChild(view);
    this.plainView = view;
  }

  /** Hub home plus an optional player-picker overlay. Rebuilt in place after picker edits. */
  private hubHome(tex: Record<string, Texture>, pickerOpen = false): Container {
    const store = this.opts.progression!;
    const wrap = new Container();
    wrap.label = "hub-home-wrap";
    const rebuild = (open: boolean): void => {
      const parent = wrap.parent;
      if (!parent) return;
      const fresh = this.hubHome(tex, open);
      parent.addChild(fresh);
      this.plainView = fresh;
      wrap.destroy({ children: true });
    };
    const home = new HubHomeView(this.opts.registry.list(), this.opts.navigate, store, tex, {
      openPlayers: () => rebuild(true),
    });
    wrap.addChild(home.view);
    if (pickerOpen) {
      const picker = new PlayerPickerView(store, tex, () => rebuild(true), () => rebuild(false));
      wrap.addChild(picker.view);
    }
    return wrap;
  }

  private unmountCurrent(): void {
    if (this.mounted) {
      this.mounted.unmount();
      this.mounted = null;
    }
    if (this.mountRoot) {
      this.mountRoot.destroy({ children: true });
      this.mountRoot = null;
    }
    if (this.plainView) {
      this.plainView.destroy({ children: true });
      this.plainView = null;
    }
  }
}

export { GamePlaceholderView };
