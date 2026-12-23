import tunables from "../../public-tunables/gameplay-tunables.json" with { type: "json" };

const ht = tunables.hand_tracking;

/** Designer values, copied verbatim from gameplay-tunables.json hand_tracking. */
export const HAND_TUNABLES = {
  maxHands: ht.max_hands,
  coPlayEnabled: ht.co_play_enabled,
  hitboxRadiusPx: ht.hitbox_radius_px,
  fruitHitboxPaddingPx: ht.fruit_hitbox_padding_px,
  arcadeSliceVelocityPxS: ht.slice_velocity_threshold_px_s,
  toddlerSliceVelocityPxS: ht.toddler_wave_assist_threshold_px_s,
  trailLifetimeMs: ht.trail_lifetime_ms,
  trailMaxWidthPx: ht.trail_max_width_px,
  trailColors: ht.trail_colors as Record<string, string>,
} as const;

/** Engineering defaults not in the Designer file; all overridable. */
export const TRACKING_DEFAULTS = {
  /** Single-frame jump above this (stage px) is a discontinuity. */
  teleportMaxJumpPx: 450,
  /** A hand missing longer than this breaks its trail on return. */
  maxGapMs: 150,
  /** EMA time constant for hand positions; ~25 ms keeps swipe lag small. */
  smoothingTauMs: 25,
  /** Index tip fully trusted at/above this visibility, ignored at/below the low one. */
  indexVisibilityHigh: 0.7,
  indexVisibilityLow: 0.35,
  /** Below this wrist visibility the hand counts as not present. */
  minHandVisibility: 0.4,
  /** A slot keeps its identity this long after its player disappears. */
  slotMemoryMs: 2500,
  /** Mouse counts as absent when it has not moved for this long. */
  mouseIdleMs: 1500,
} as const;
