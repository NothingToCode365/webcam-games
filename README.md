# webcam-games

pnpm workspace monorepo for the AzizHome webcam games at [games.azizhome.net](https://games.azizhome.net).

Each game lives in `apps/` as its own Vite + TypeScript package. Shared MediaPipe assets and the same-origin network guard live in `packages/`.

## Games

| App | Directory | Local port | Caddy hostname |
| --- | --- | --- | --- |
| Messy Monkeys | `apps/messy-monkeys` | `5173` (dev) | `webcam.azizhome.net` |
| Sled Surfers | `apps/sled-surfers` | `5174` (dev) | `webcam2.azizhome.net` |
| Fruit Splash | `apps/fruit-splash` | `4175` (preview; dev is `5175`) | `fruit.azizhome.net` |
| Monkey Moves / Fitness Hub | `apps/fitness-hub` | `4176` (preview; dev is `5176`) | `fitness.azizhome.net` |

## Prerequisites

- Node.js 22+
- pnpm 10 (`packageManager` in the root `package.json`)

## Install

From the monorepo root:

```sh
pnpm install
```

## Run a game

```sh
pnpm dev:messy-monkeys    # http://localhost:5173/
pnpm dev:sled-surfers     # http://localhost:5174/
pnpm dev:fruit-splash     # http://localhost:5175/
pnpm dev:fitness-hub      # http://localhost:5176/
```

Fruit Splash and Fitness Hub are served in production from each app's static `dist/` build. Preview those builds with:

```sh
pnpm --filter fruit-splash preview    # http://localhost:4175/
pnpm --filter fitness-hub preview     # http://localhost:4176/
```

Each app README covers camera, debug flags, and game-specific notes.

## Build

```sh
pnpm build                      # all workspace packages
pnpm build:messy-monkeys
pnpm build:sled-surfers
pnpm build:fruit-splash
pnpm build:fitness-hub
```

## Test and typecheck

```sh
pnpm test                       # all packages that define a test script (one app at a time)
pnpm test:messy-monkeys
pnpm test:sled-surfers
pnpm test:fruit-splash
pnpm test:fitness-hub
pnpm typecheck                  # tsc --noEmit in every package
```

## Layout

```
apps/                      # one package per game
packages/mediapipe-assets  # shared pose model and WASM, served at /mediapipe/
packages/net               # shared same-origin fetch/XHR guard
pnpm-workspace.yaml
package.json
```
