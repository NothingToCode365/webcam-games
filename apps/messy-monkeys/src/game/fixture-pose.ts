import { skeletonFrom, type DollFixture } from "./fixtures.ts";
import type { Landmark } from "../tracking/types.ts";

/**
 * Dev aid: `?pose=fixture` drives the doll from a fixed skeleton, no camera
 * needed. Right arm (screen-right) reaches up and out, straight; left arm is
 * bent, so the sponge goes to the right hand. Ignored in production builds.
 */
export function fixturePoseFromSearch(search: string, dev: boolean): Landmark[] | null {
  if (!dev) return null;
  const query = search.startsWith("?") ? search.slice(1) : search;
  if (new URLSearchParams(query).get("pose") !== "fixture") return null;
  const fixture: DollFixture = {
    nose: [0.5, 0.27],
    leftEar: [0.465, 0.28],
    rightEar: [0.535, 0.28],
    leftShoulder: [0.42, 0.4],
    rightShoulder: [0.58, 0.4],
    leftElbow: [0.39, 0.53],
    leftWrist: [0.37, 0.65],
    rightElbow: [0.67, 0.31],
    rightWrist: [0.76, 0.22],
    leftHip: [0.45, 0.68],
    rightHip: [0.55, 0.68],
  };
  return skeletonFrom(fixture);
}
