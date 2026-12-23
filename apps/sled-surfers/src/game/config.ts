/**
 * Every tunable number for the prototype lives here, so steering can be
 * re-tuned for small children's arms without hunting through the code.
 * Angles are degrees; times are milliseconds unless the name says otherwise.
 */

/** Style guide section 4: OutRun-style projection on the 1920x1080 frame. */
export const PROJECTION = {
  frameWidth: 1920,
  frameHeight: 1080,
  horizonY: 430,
  focal: 370,
  chuteHalfWidthPx: 600,
  /** Rider depth; ground y = 430 + 370 / 1.22 ≈ 733. */
  riderZ: 1.22,
  riderScale: 0.8,
  spawnZ: 30,
  despawnZ: 0.9,
  /** Lateral follow lag of the camera, seconds. */
  cameraLagSeconds: 0.12,
} as const;

/** Style guide section 7 and manifest hud_tilt_dial.zones_deg. */
export const STEERING = {
  deadZoneDeg: 6,
  rampEndDeg: 30,
  fullLockEndDeg: 40,
  /** Marker clamp on the dial. */
  dialMaxDeg: 50,
  /** Webcam aspect used to turn normalized landmarks into a visual angle. */
  cameraAspect: 16 / 9,
  /** EMA time constant on the tilt angle, seconds (≈ 60 ms lag). */
  smoothingTauSeconds: 0.06,
  minVisibility: 0.5,
  /** Both wrists this far (normalized y) below the shoulders = arms down. */
  armsDownDrop: 0.2,
  /** Wrists (or elbows) missing longer than this counts as tracking lost. */
  lostAfterMs: 300,
  /** Steer decays to 0 over this long once lost. */
  lostDecayMs: 250,
  /** After this long lost, game time slows. */
  slowAfterMs: 1500,
  lostTimeScale: 0.3,
} as const;

/** Rider movement across the chute. laneX is -1..1 across the chute. */
export const RIDER = {
  /** Lane units per second at full steer. */
  lateralSpeed: 0.9,
  minLaneX: -0.86,
  maxLaneX: 0.86,
  /** Half-width of the tube in lane units (tube ≈ 250 sprite px × 0.8 / 600). */
  halfWidthLane: 0.16,
  leanThreshold: 0.35,
} as const;

/** Speed in metres per second. Displayed as MPH. */
export const SPEED = {
  cruise: 22,
  max: 44,
  /** Cruise speed grows by this much per metre, capped at max. */
  rampPerMetre: 0.004,
  /** After a bonk, speed climbs back toward cruise at this rate (m/s²). */
  recovery: 6,
  /** Bonk speed multipliers from the manifest `effect` notes. */
  bonkFactor: {
    snowplow: 0.35,
    ice_wall: 0.5,
    pine: 0.55,
    lamp_post: 0.6,
  },
  mphPerUnit: 2.237,
  rampBoost: 1.25,
  rampBoostMs: 900,
  airMs: 700,
} as const;

/** Gestures for start, pause and resume, and the crash screen. */
export const GESTURES = {
  startHoldMs: 1000,
  startDrainMs: 300,
  pauseHoldMs: 1200,
  resumeHoldMs: 1000,
  /** Crash screen length before returning to the title. */
  crashMs: 1800,
} as const;

/** Spawning, in metres along the run. Gaps are time-based so they hold as speed ramps. */
export const SPAWN = {
  seed: 20261215,
  /** Depth units per metre: z = riderZ + aheadMetres × this. */
  depthPerMetre: 0.32,
  firstRowMetres: 90,
  /** Camera, pose and smoothing latency plus a kid's reaction time, seconds. */
  reactionBudgetSeconds: 0.9,
  /** Absolute minimum time between obstacle rows, seconds of travel at top speed. */
  minGapSeconds: 1.6,
  /** Extra slack on top of the reachability time, seconds. */
  gapSlackSeconds: 0.3,
  /** Start easing: rows before this distance get extra time. */
  easeUntilMetres: 250,
  easeExtraSeconds: 1.2,
  /** Minimum width of a clear stretch of lane positions, lane units. */
  clearLaneMargin: 0.06,
  generateAheadMetres: 160,
  lanes: [-0.6, 0, 0.6],
  coinLineMin: 5,
  coinLineMax: 8,
  coinSpacingMetres: 3,
  gemEveryMetres: 400,
  sceneryEveryMetres: 14,
} as const;

/** Scoring. */
export const SCORE = {
  coin: 1,
  gem: 5,
} as const;

/**
 * Audio. The kit's speed-follow assumes 10-60 MPH; this maps it onto the
 * game's real range: cruise (22 m/s) up to the cap (44 m/s), in MPH.
 */
export const AUDIO = {
  speedMinMph: SPEED.cruise * SPEED.mphPerUnit,
  speedMaxMph: SPEED.max * SPEED.mphPerUnit,
  musicBus: 0.9,
  sfxBus: 1.0,
  ambienceBus: 1.0,
  coinComboWindowMs: 700,
  steerSwishCooldownMs: 250,
  warnTickMs: 500,
  crossfadeMs: 600,
  intensitySmoothingMs: 400,
  carveSmoothingMs: 150,
  /** Near miss: passed an obstacle within this many lane units without hitting. */
  nearMissLane: 0.15,
} as const;

/** Life loss rules (nurth, Dec 15): a direct hit on any obstacle costs a heart. */
export const LIVES_RULES = {
  /** Direct hit when |rider centre - obstacle centre| <= obstacle half-width * this fraction. */
  directHitHalfWidthFraction: 1.0,
} as const;
