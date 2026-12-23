import { insideRect, type Rect } from "../stage/layout.ts";
import { MIN_VISIBILITY, poseMetrics, type PoseMetrics, type StagePose } from "./types.ts";

export interface PlayZoneConfig {
  /** Active play area on the 1920x1080 stage. A pose counts as inside when its torso centre is in this box. */
  zone: Rect;
  /** Minimum torso height (hipMid.y - shoulderMid.y) in px. Smaller = distant or background. */
  minTorsoHeight: number;
  /** Minimum overall visible pose height in px. */
  minPoseHeight: number;
  /** Minimum visibility for nose, shoulders and hips. */
  minCoreVisibility: number;
  /**
   * Seated posture: (kneeMid.y - hipMid.y) / torsoHeight below this means the thighs point
   * toward the camera (sitting) rather than down (standing).
   */
  seatedKneeDropRatio: number;
  /** Score multiplier applied to a seated pose while a larger standing pose is a candidate. */
  seatedPenalty: number;
  /**
   * A seated pose whose lowest visible point is above this stage y is a background
   * bystander (couch behind the play area) and is rejected even when alone.
   * A seated person close to the camera reaches lower and stays eligible.
   */
  seatedBackgroundBottomY: number;
  /** Score multiplier for the candidate that matches the currently locked player. */
  stickinessBonus: number;
  /** Max torso-centre distance (px) for a candidate to count as the locked player. */
  lockMatchDistancePx: number;
  /** How long (ms) the lock is remembered after the locked player disappears. */
  lockHoldMs: number;
  /** Weight of size in the score: score = torsoHeight * centrality. */
  centralityFloor: number;
}

/**
 * Defaults for one player. The play zone is wide enough for sideways dodging
 * (Jungle Dodge lanes span x 150..1770 at the near edge) and starts above the
 * calibration head guide.
 */
export const DEFAULT_PLAY_ZONE: PlayZoneConfig = {
  zone: { x: 160, y: 80, w: 1600, h: 1000 },
  minTorsoHeight: 70,
  minPoseHeight: 220,
  minCoreVisibility: MIN_VISIBILITY,
  seatedKneeDropRatio: 0.35,
  seatedPenalty: 0.35,
  seatedBackgroundBottomY: 760,
  stickinessBonus: 1.6,
  lockMatchDistancePx: 260,
  lockHoldMs: 700,
  centralityFloor: 0.5,
};

export type RejectReason = "incomplete" | "low-visibility" | "outside-zone" | "too-small" | "background-seated";

export interface PoseScore {
  index: number;
  metrics: PoseMetrics;
  seated: boolean;
  /** True when this candidate matches the locked player. */
  locked: boolean;
  score: number;
  rejected: RejectReason | null;
}

/** Lock on the active player, carried between frames. */
export interface ForegroundLock {
  centerX: number;
  centerY: number;
  torsoHeight: number;
  lastSeenMs: number;
}

export interface ForegroundResult {
  /** Index into the input array, or null when nobody qualifies. */
  index: number | null;
  pose: StagePose | null;
  scores: PoseScore[];
  /** Lock to pass into the next frame. */
  lock: ForegroundLock | null;
}

function lowestVisibleY(pose: StagePose): number {
  let bottom = -Infinity;
  for (const l of pose) if (l.visibility >= MIN_VISIBILITY && l.y > bottom) bottom = l.y;
  return bottom;
}

function isSeated(m: PoseMetrics, cfg: PlayZoneConfig): boolean {
  if (!m.kneeMid || m.kneeMid.visibility < MIN_VISIBILITY || m.torsoHeight <= 0) return false;
  return (m.kneeMid.y - m.hipMid.y) / m.torsoHeight < cfg.seatedKneeDropRatio;
}

function centrality(m: PoseMetrics, zone: Rect, floor: number): number {
  const cx = zone.x + zone.w / 2;
  const dx = Math.min(1, Math.abs(m.centerX - cx) / (zone.w / 2));
  return 1 - (1 - floor) * dx;
}

function matchesLock(m: PoseMetrics, lock: ForegroundLock, cfg: PlayZoneConfig): boolean {
  const d = Math.hypot(m.centerX - lock.centerX, m.centerY - lock.centerY);
  const sizeRatio = lock.torsoHeight > 0 ? m.torsoHeight / lock.torsoHeight : 1;
  return d <= cfg.lockMatchDistancePx && sizeRatio > 0.6 && sizeRatio < 1.6;
}

/**
 * Pick the active foreground player from all detected poses (stage coordinates).
 * Pure: pass the previous result's lock back in to get stickiness across frames.
 *
 * Order of checks per pose: complete 33 landmarks, core landmarks visible, torso
 * centre inside the play zone, torso and pose height above minimums. Remaining
 * candidates are scored by torso height (foreground scale) and closeness to the
 * zone centre. A seated pose is penalised only while a larger standing candidate
 * exists, so a seated-only frame is not silently dropped. The locked player gets
 * a stickiness bonus so a one-frame passer-by cannot steal focus.
 */
export function selectForegroundPose(
  poses: readonly StagePose[],
  zoneConfig: Partial<PlayZoneConfig> = {},
  previousLock: ForegroundLock | null = null,
  nowMs = 0,
): ForegroundResult {
  const cfg: PlayZoneConfig = { ...DEFAULT_PLAY_ZONE, ...zoneConfig, zone: zoneConfig.zone ?? DEFAULT_PLAY_ZONE.zone };
  const lockAlive = previousLock !== null && nowMs - previousLock.lastSeenMs <= cfg.lockHoldMs;

  const scores: PoseScore[] = [];
  poses.forEach((pose, index) => {
    const m = poseMetrics(pose);
    if (!m) {
      return;
    }
    const entry: PoseScore = { index, metrics: m, seated: isSeated(m, cfg), locked: false, score: 0, rejected: null };
    const coreVisible =
      m.nose.visibility >= cfg.minCoreVisibility &&
      m.shoulderMid.visibility >= cfg.minCoreVisibility &&
      m.hipMid.visibility >= cfg.minCoreVisibility;
    if (!coreVisible) entry.rejected = "low-visibility";
    else if (!insideRect({ x: m.centerX, y: m.centerY }, cfg.zone)) entry.rejected = "outside-zone";
    else if (m.torsoHeight < cfg.minTorsoHeight || m.poseHeight < cfg.minPoseHeight) entry.rejected = "too-small";
    else if (entry.seated && lowestVisibleY(pose) < cfg.seatedBackgroundBottomY) entry.rejected = "background-seated";
    scores.push(entry);
  });

  // Incomplete poses are reported too.
  poses.forEach((pose, index) => {
    if (!poseMetrics(pose)) {
      scores.push({
        index,
        metrics: { nose: { x: 0, y: 0, z: 0, visibility: 0 }, shoulderMid: { x: 0, y: 0, z: 0, visibility: 0 }, hipMid: { x: 0, y: 0, z: 0, visibility: 0 }, kneeMid: null, ankleMid: null, torsoHeight: 0, poseHeight: 0, centerX: 0, centerY: 0 },
        seated: false,
        locked: false,
        score: 0,
        rejected: "incomplete",
      });
    }
  });
  scores.sort((a, b) => a.index - b.index);

  const candidates = scores.filter((s) => s.rejected === null);
  const largestStanding = Math.max(0, ...candidates.filter((c) => !c.seated).map((c) => c.metrics.torsoHeight));

  for (const c of candidates) {
    let s = c.metrics.torsoHeight * centrality(c.metrics, cfg.zone, cfg.centralityFloor);
    if (c.seated && largestStanding > c.metrics.torsoHeight) s *= cfg.seatedPenalty;
    if (lockAlive && previousLock && matchesLock(c.metrics, previousLock, cfg)) {
      c.locked = true;
      s *= cfg.stickinessBonus;
    }
    c.score = s;
  }

  let best: PoseScore | null = null;
  for (const c of candidates) {
    if (!best || c.score > best.score) best = c;
  }

  if (best) {
    return {
      index: best.index,
      pose: poses[best.index]!,
      scores,
      lock: { centerX: best.metrics.centerX, centerY: best.metrics.centerY, torsoHeight: best.metrics.torsoHeight, lastSeenMs: nowMs },
    };
  }
  return { index: null, pose: null, scores, lock: lockAlive ? previousLock : null };
}

/** Stateful wrapper around selectForegroundPose that carries the lock between frames. */
export class ForegroundFilter {
  private lock: ForegroundLock | null = null;
  private last: ForegroundResult | null = null;
  private readonly config: Partial<PlayZoneConfig>;

  constructor(config: Partial<PlayZoneConfig> = {}) {
    this.config = config;
  }

  update(poses: readonly StagePose[], nowMs: number): ForegroundResult {
    const r = selectForegroundPose(poses, this.config, this.lock, nowMs);
    this.lock = r.lock;
    this.last = r;
    return r;
  }

  get lastResult(): ForegroundResult | null {
    return this.last;
  }

  reset(): void {
    this.lock = null;
    this.last = null;
  }
}
