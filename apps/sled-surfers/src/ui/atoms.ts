import { Container, NineSliceSprite, Sprite, Text, type TextStyleOptions } from "pixi.js";
import type { Textures } from "../render/assets.ts";

export const INK = 0x17325c;

export const STATE_COLOR = {
  dead: 0xffffff,
  steer: 0x36d67a,
  full: 0xffb020,
  over: 0xff4d4d,
  lost: 0x9aa8bf,
} as const;

/** Atom: navy glass plate, nine-sliced. */
export function plate(t: Textures, w: number, h: number): NineSliceSprite {
  return new NineSliceSprite({ texture: t.hud_plate, leftWidth: 48, topHeight: 48, rightWidth: 48, bottomHeight: 48, width: w, height: h });
}

export function numberText(text: string, size: number, stroke = 6): Text {
  const style: TextStyleOptions = {
    fontFamily: "Lilita One",
    fontSize: size,
    fill: 0xffffff,
    stroke: { color: INK, width: stroke, join: "round" },
  };
  return new Text({ text, style });
}

export function labelText(text: string, size: number, fill = 0xffffff, weight: "600" | "700" = "700", stroke = 0): Text {
  const style: TextStyleOptions = {
    fontFamily: "Fredoka",
    fontSize: size,
    fontWeight: weight,
    fill,
  };
  if (stroke > 0) style.stroke = { color: INK, width: stroke, join: "round" };
  return new Text({ text, style });
}

export function centered(sprite: Sprite, x: number, y: number): Sprite {
  sprite.anchor.set(0.5);
  sprite.position.set(x, y);
  return sprite;
}

export { Container };
