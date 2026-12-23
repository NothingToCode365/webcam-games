import type { FitnessGameModule, GameId, GameModuleContext, GameRegistry } from "./registry.ts";
import { GamePlaceholderView } from "./hub-view.ts";

const TITLES: Record<GameId, string> = {
  "obstacle-course": "Obstacle Course",
  "hurdle-race": "Hurdle Race",
  relay: "Relay",
  kickball: "Kickball",
};

/** "Coming soon" module used until a game's tickets land. Same interface as the real game. */
export class PlaceholderGameModule implements FitnessGameModule {
  readonly status = "coming-soon" as const;
  readonly id: GameId;
  readonly title: string;
  private view: GamePlaceholderView | null = null;

  constructor(id: GameId, title = TITLES[id]) {
    this.id = id;
    this.title = title;
  }

  mount(ctx: GameModuleContext): void {
    this.view = new GamePlaceholderView(this, ctx.scene, () => ctx.exit());
    ctx.root.addChild(this.view.view);
  }

  unmount(): void {
    this.view?.view.destroy({ children: true });
    this.view = null;
  }
}

export function registerPlaceholderGames(registry: GameRegistry): GameRegistry {
  for (const id of Object.keys(TITLES) as GameId[]) registry.register(new PlaceholderGameModule(id));
  return registry;
}
