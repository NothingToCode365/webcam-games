import { AUDIO } from "../game/config.ts";

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

export function speed01(mph: number): number {
  return clamp01((mph - AUDIO.speedMinMph) / (AUDIO.speedMaxMph - AUDIO.speedMinMph));
}

export function intensityGain(s: number): number {
  if (s <= 0.35) return 0;
  return 0.8 * ((s - 0.35) / 0.65);
}

export function windGain(s: number): number {
  if (s <= 0.5) return 0;
  return 0.35 * ((s - 0.5) / 0.5);
}

export function carveParams(s: number, steer: number): { rate: number; volume: number } {
  return {
    rate: lerp(0.85, 1.3, s),
    volume: lerp(0.2, 0.6, s) * (1 + 0.15 * Math.min(1, Math.abs(steer))),
  };
}
