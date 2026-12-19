import type { Landmark } from "../tracking/types.ts";

/**
 * Pure paper-doll pose math. No Pixi, no MediaPipe, no DOM.
 *
 * Input landmarks are the tracker's output: mirrored into screen space
 * (child's right = screen-right) and smoothed, normalized 0-1.
 * Angles follow the manifest: radians, 0 = rest (limbs point down, head and
 * torso upright), positive = clockwise on screen.
 */

export const DollLandmark = {
  nose: 0,
  leftEar: 7,
  rightEar: 8,
  leftShoulder: 11,
  rightShoulder: 12,
  leftElbow: 13,
  rightElbow: 14,
  leftWrist: 15,
  rightWrist: 16,
  leftHip: 23,
  rightHip: 24,
} as const;

/** Art geometry from public/art/sponge/manifest.json, in art pixels. */
export const ART = {
  torsoShoulderSpan: 184 - 46,
  torsoShoulderMidY: 66,
  torsoNeckY: 30,
  torsoHipMidY: 244,
  upperArmLength: 101 - 35,
  forearmLength: 95 - 31,
  /** Head top above the torso shoulder line, plus torso below it. */
  dollHeight: 66 - 30 + 204 + (260 - 66),
} as const;

/** Body parts are see-through so the mess on the glass shows through. */
export const DOLL_ALPHA = 0.65;

/** The doll is never drawn shorter than this fraction of the stage height. */
export const MIN_DOLL_HEIGHT_FRACTION = 0.6;
/** Shoulder span is clamped to this fraction of the stage width. */
export const MAX_SHOULDER_SPAN_FRACTION = 0.6;

const MIN_VISIBILITY = 0.3;

export interface StageSize {
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface PartTransform {
  /** Pivot position in stage pixels. */
  x: number;
  y: number;
  rotation: number;
}

export interface ArmPose {
  /** Pivot: shoulder. elbow: where the forearm attaches. */
  upper: PartTransform & { elbow: Point };
  /** Pivot: elbow. wrist: where the hand attaches. */
  forearm: PartTransform & { wrist: Point };
  /** Pivot: wrist. The mitt hangs from here. */
  hand: PartTransform;
  /** Screen-left arm uses the mirrored art (scale.x = -1). */
  mirror: boolean;
  /** Shoulder-to-wrist reach divided by arm length, roughly 0..1. */
  extension: number;
}

export interface DollPose {
  scale: number;
  torso: PartTransform & { neck: Point };
  head: PartTransform;
  arms: { left: ArmPose; right: ArmPose };
}

interface Px extends Point {
  visible: boolean;
}

function toPx(landmarks: readonly Landmark[], index: number, stage: StageSize): Px {
  const point = landmarks[index];
  return {
    x: (point?.x ?? 0) * stage.width,
    y: (point?.y ?? 0) * stage.height,
    visible: !!point && point.visibility >= MIN_VISIBILITY,
  };
}

function midpoint(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

function distance(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/** Angle of the direction from a to b, 0 when b is straight below a, clockwise positive. */
export function limbAngle(a: Point, b: Point): number {
  return Math.atan2(-(b.x - a.x), b.y - a.y);
}

/** Angle of the line from a screen-left point to a screen-right point, 0 when level. */
export function tiltAngle(left: Point, right: Point): number {
  return Math.atan2(right.y - left.y, right.x - left.x);
}

function step(from: Point, angle: number, length: number): Point {
  // Rest direction is +y (down); clockwise rotation by angle.
  return { x: from.x - Math.sin(angle) * length, y: from.y + Math.cos(angle) * length };
}

function rotateOffset(offset: Point, angle: number): Point {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return { x: offset.x * c - offset.y * s, y: offset.x * s + offset.y * c };
}

function buildArm(
  shoulder: Px,
  elbow: Px,
  wrist: Px,
  scale: number,
  mirror: boolean,
): ArmPose {
  const upperAngle = elbow.visible ? limbAngle(shoulder, elbow) : 0;
  const forearmAngle = elbow.visible && wrist.visible ? limbAngle(elbow, wrist) : upperAngle;
  const upperLength = ART.upperArmLength * scale;
  const forearmLength = ART.forearmLength * scale;
  const elbowPoint = step(shoulder, upperAngle, upperLength);
  const wristPoint = step(elbowPoint, forearmAngle, forearmLength);

  const armLength = distance(shoulder, elbow) + distance(elbow, wrist);
  const extension = armLength > 0 ? distance(shoulder, wrist) / armLength : 0;

  return {
    upper: { x: shoulder.x, y: shoulder.y, rotation: upperAngle, elbow: elbowPoint },
    forearm: { x: elbowPoint.x, y: elbowPoint.y, rotation: forearmAngle, wrist: wristPoint },
    hand: { x: wristPoint.x, y: wristPoint.y, rotation: forearmAngle },
    mirror,
    extension,
  };
}

/**
 * Maps one mirrored, smoothed skeleton to doll part transforms in stage pixels.
 * Returns null when the torso cannot be located.
 */
export function landmarksToPose(
  landmarks: readonly Landmark[],
  stage: StageSize,
): DollPose | null {
  if (landmarks.length === 0 || stage.width <= 0 || stage.height <= 0) return null;

  const ls = toPx(landmarks, DollLandmark.leftShoulder, stage);
  const rs = toPx(landmarks, DollLandmark.rightShoulder, stage);
  if (!ls.visible || !rs.visible) return null;

  const lh = toPx(landmarks, DollLandmark.leftHip, stage);
  const rh = toPx(landmarks, DollLandmark.rightHip, stage);

  const shoulderMid = midpoint(ls, rs);
  const shoulderSpan = distance(ls, rs);

  let scale: number;
  if (shoulderSpan > 1) {
    scale = Math.min(shoulderSpan, MAX_SHOULDER_SPAN_FRACTION * stage.width) / ART.torsoShoulderSpan;
  } else if (lh.visible && rh.visible) {
    scale = distance(shoulderMid, midpoint(lh, rh)) / (ART.torsoHipMidY - ART.torsoShoulderMidY);
  } else {
    scale = 0;
  }
  const minScale = (MIN_DOLL_HEIGHT_FRACTION * stage.height) / ART.dollHeight;
  scale = Math.max(scale, minScale);

  const torsoRotation = tiltAngle(ls, rs);
  const neckOffset = rotateOffset({ x: 0, y: ART.torsoNeckY - ART.torsoShoulderMidY }, torsoRotation);
  const neck = { x: shoulderMid.x + neckOffset.x, y: shoulderMid.y + neckOffset.y };

  const leftEar = toPx(landmarks, DollLandmark.leftEar, stage);
  const rightEar = toPx(landmarks, DollLandmark.rightEar, stage);
  const headRotation =
    leftEar.visible && rightEar.visible && distance(leftEar, rightEar) > 1
      ? tiltAngle(leftEar, rightEar)
      : torsoRotation;

  const left = buildArm(
    ls,
    toPx(landmarks, DollLandmark.leftElbow, stage),
    toPx(landmarks, DollLandmark.leftWrist, stage),
    scale,
    true,
  );
  const right = buildArm(
    rs,
    toPx(landmarks, DollLandmark.rightElbow, stage),
    toPx(landmarks, DollLandmark.rightWrist, stage),
    scale,
    false,
  );

  return {
    scale,
    torso: { x: shoulderMid.x, y: shoulderMid.y, rotation: torsoRotation, neck },
    head: { x: neck.x, y: neck.y, rotation: headRotation },
    arms: { left, right },
  };
}

/** Margin kept between the doll's art and the stage edge, in stage pixels. */
export const STAGE_MARGIN = 8;

/**
 * Art bounding box of each part relative to its pivot, in art pixels, before
 * rotation. Generous: it uses the full image rectangle.
 */
interface Extent {
  pivot: Point;
  width: number;
  height: number;
}

const EXTENTS = {
  torso: { pivot: { x: 115, y: 66 }, width: 230, height: 260 },
  head: { pivot: { x: 120, y: 204 }, width: 240, height: 228 },
  face: { pivot: { x: 75, y: 50 }, width: 150, height: 100 },
  upper: { pivot: { x: 35, y: 35 }, width: 70, height: 136 },
  forearm: { pivot: { x: 31, y: 31 }, width: 62, height: 126 },
  mitt: { pivot: { x: 78, y: 30 }, width: 180, height: 198 },
} as const satisfies Record<string, Extent>;

function corners(at: Point, rotation: number, extent: Extent, scale: number): Point[] {
  const xs = [-extent.pivot.x, extent.width - extent.pivot.x];
  const ys = [-extent.pivot.y, extent.height - extent.pivot.y];
  const out: Point[] = [];
  for (const x of xs) {
    for (const y of ys) {
      const o = rotateOffset({ x: x * scale, y: y * scale }, rotation);
      out.push({ x: at.x + o.x, y: at.y + o.y });
    }
  }
  return out;
}

/** Axis-aligned bounds of every drawn part, including both mitts. */
export function dollBounds(
  pose: DollPose,
): { minX: number; minY: number; maxX: number; maxY: number } {
  const s = pose.scale;
  const facePart = EXTENTS.face;
  const headFace = { x: 120, y: 142 };
  const faceOffset = rotateOffset(
    { x: (headFace.x - 120) * s, y: (headFace.y - 204) * s },
    pose.head.rotation,
  );
  const points: Point[] = [
    ...corners(pose.torso, pose.torso.rotation, EXTENTS.torso, s),
    ...corners(pose.head, pose.head.rotation, EXTENTS.head, s),
    ...corners(
      { x: pose.head.x + faceOffset.x, y: pose.head.y + faceOffset.y },
      pose.head.rotation,
      facePart,
      s,
    ),
  ];
  for (const arm of [pose.arms.left, pose.arms.right]) {
    points.push(...corners(arm.upper, arm.upper.rotation, EXTENTS.upper, s));
    points.push(...corners(arm.forearm, arm.forearm.rotation, EXTENTS.forearm, s));
    points.push(...corners(arm.hand, arm.hand.rotation, EXTENTS.mitt, s));
  }
  return {
    minX: Math.min(...points.map((p) => p.x)),
    minY: Math.min(...points.map((p) => p.y)),
    maxX: Math.max(...points.map((p) => p.x)),
    maxY: Math.max(...points.map((p) => p.y)),
  };
}

function mapPose(pose: DollPose, f: (p: Point) => Point, k: number): DollPose {
  const part = <T extends Point>(p: T): T => ({ ...p, ...f(p) });
  const arm = (a: ArmPose): ArmPose => ({
    ...a,
    upper: { ...part(a.upper), elbow: f(a.upper.elbow) },
    forearm: { ...part(a.forearm), wrist: f(a.forearm.wrist) },
    hand: part(a.hand),
  });
  return {
    scale: pose.scale * k,
    torso: { ...part(pose.torso), neck: f(pose.torso.neck) },
    head: part(pose.head),
    arms: { left: arm(pose.arms.left), right: arm(pose.arms.right) },
  };
}

/**
 * Keeps the whole doll on the stage. A child close to the camera, or reaching
 * up, would otherwise push the head or a mitt past the edge, which reads badly
 * from across the room. Scales the doll down about its shoulder midpoint only
 * if it cannot fit at all, then shifts it the smallest distance that brings
 * every part back inside the margin. Angles never change.
 */
export function fitDollToStage(pose: DollPose, stage: StageSize): DollPose {
  const m = STAGE_MARGIN;
  let fitted = pose;
  let b = dollBounds(fitted);
  const availW = stage.width - 2 * m;
  const availH = stage.height - 2 * m;
  const k = Math.min(1, availW / (b.maxX - b.minX), availH / (b.maxY - b.minY));
  if (k < 1) {
    const c = { x: pose.torso.x, y: pose.torso.y };
    fitted = mapPose(fitted, (p) => ({ x: c.x + (p.x - c.x) * k, y: c.y + (p.y - c.y) * k }), k);
    b = dollBounds(fitted);
  }
  let dx = 0;
  let dy = 0;
  if (b.minX < m) dx = m - b.minX;
  else if (b.maxX > stage.width - m) dx = stage.width - m - b.maxX;
  if (b.minY < m) dy = m - b.minY;
  else if (b.maxY > stage.height - m) dy = stage.height - m - b.maxY;
  if (dx !== 0 || dy !== 0) {
    fitted = mapPose(fitted, (p) => ({ x: p.x + dx, y: p.y + dy }), 1);
  }
  return fitted;
}
