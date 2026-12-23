import { Container, Sprite } from "pixi.js";
import { tex } from "./assets.ts";

/** Full-stage Sunny Orchard backdrop. */
export function buildOrchard(): Container {
  const c = new Container();
  c.label = "orchard";
  const bg = new Sprite(tex("bg_sunny_orchard"));
  bg.position.set(0, 0);
  c.addChild(bg);
  return c;
}
