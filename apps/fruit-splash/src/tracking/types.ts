/** One normalized pose landmark in image space. x and y are 0-1, origin top-left, not mirrored. */
export interface Landmark {
  x: number;
  y: number;
  z: number;
  visibility: number;
}

/** A point in 1920x1080 logical stage pixels. */
export interface StagePoint {
  x: number;
  y: number;
}

export const POSE_LANDMARK_COUNT = 33;

/** MediaPipe pose indices. Left/right are the person's own, not the image's. */
export const PoseIndex = {
  nose: 0,
  leftShoulder: 11,
  rightShoulder: 12,
  leftElbow: 13,
  rightElbow: 14,
  leftWrist: 15,
  rightWrist: 16,
  leftPinky: 17,
  rightPinky: 18,
  leftIndex: 19,
  rightIndex: 20,
  leftHip: 23,
  rightHip: 24,
} as const;

/** What a multi-pose detector returns: 0-2 raw, unmirrored poses. */
export interface RawMultiPose {
  poses: readonly (readonly Landmark[])[];
}

/**
 * Thin detector interface. MediaPipe implements it; tests and ?pose=fixture
 * pass deterministic fakes, so nothing below needs the model.
 */
export interface MultiPoseDetector {
  detect(timestampMs: number): RawMultiPose;
}

export type PlayerSlot = 0 | 1;

export const HAND_IDS = ["hand_0_left", "hand_1_right", "hand_2_coplay_a", "hand_3_coplay_b"] as const;
export type HandId = (typeof HAND_IDS)[number];

/** Which player slot and anatomical side each hand id belongs to. */
export const HAND_OWNER: Record<HandId, { player: PlayerSlot; side: "left" | "right" }> = {
  hand_0_left: { player: 0, side: "left" },
  hand_1_right: { player: 0, side: "right" },
  hand_2_coplay_a: { player: 1, side: "left" },
  hand_3_coplay_b: { player: 1, side: "right" },
};

export type SliceMode = "arcade" | "toddler";

export interface TrailPoint extends StagePoint {
  t: number;
}

/** One active slice: the swept segment from the previous to the current hand position. */
export interface SliceSegment {
  prev: StagePoint;
  curr: StagePoint;
  velocityPxS: number;
  handId: HandId;
}

export interface HandState {
  id: HandId;
  player: PlayerSlot;
  present: boolean;
  /** Smoothed stage position, or null when not present. */
  position: StagePoint | null;
  velocityPxS: number;
  /** True when this frame's movement passed the slice velocity gate. */
  slicing: boolean;
  /** True when the teleport guard broke the trail this frame. */
  teleported: boolean;
  /** Which landmark the position came from, for debug. */
  source: "index" | "wrist" | "blend" | "pointer" | null;
  /** Ordered oldest -> newest, points younger than trail_lifetime_ms. */
  trail: TrailPoint[];
}

/** Unified per-frame hand output. Camera, fixture and mouse all produce this shape. */
export interface HandFrame {
  t: number;
  /** Always 4 entries, in HAND_IDS order. */
  hands: HandState[];
  /** Active slice segments this frame, ready for FS-3 swept segment-circle collision. */
  segments: SliceSegment[];
  /** Player slots currently occupied (camera/fixture); mouse reports [0] while hovering. */
  players: PlayerSlot[];
}
