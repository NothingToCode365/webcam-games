import { Text, TextStyle, type TextStyleOptions } from "pixi.js";

export const INK = 0x3b2314;
export const CREAM = 0xfffdf5;
export const FONT = {
  display: '"Baloo 2", "Fredoka", system-ui, sans-serif',
  label: '"Fredoka", system-ui, sans-serif',
  badge: '"Nunito", system-ui, sans-serif',
} as const;

export interface LabelOptions {
  font?: keyof typeof FONT;
  size: number;
  fill?: number | string;
  weight?: TextStyleOptions["fontWeight"];
  stroke?: number;
  strokeColor?: number;
  shadow?: boolean;
  align?: "left" | "center" | "right";
}

/** Chunky outlined picture-book text. Anchor defaults to centre. */
export function label(text: string, o: LabelOptions): Text {
  const style = new TextStyle({
    fontFamily: FONT[o.font ?? "display"],
    fontSize: o.size,
    fontWeight: o.weight ?? (o.font === "label" ? "700" : o.font === "badge" ? "800" : "800"),
    fill: o.fill ?? 0xffffff,
    align: o.align ?? "center",
    ...(o.stroke ? { stroke: { color: o.strokeColor ?? INK, width: o.stroke, join: "round" } } : {}),
    ...(o.shadow ? { dropShadow: { color: INK, alpha: 0.43, blur: 2, distance: 10, angle: Math.PI / 2 } } : {}),
    padding: (o.stroke ?? 0) + 12,
  });
  const t = new Text({ text, style });
  t.anchor.set(0.5);
  return t;
}
