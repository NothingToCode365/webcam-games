import type { GameId } from "../hub/registry.ts";
import { GAME_IDS } from "../hub/registry.ts";
import { didRankUp, getRankForPoints, type RankId } from "./ranks.ts";

export const STORAGE_KEY = "monkey_moves_v1";
export const SCHEMA_VERSION = 1;
export const TOP_SCORES_PER_GAME = 10;
export const MAX_PLAYERS = 8;
export const MAX_NAME_LENGTH = 12;

/** Minimal storage interface so tests and private-mode browsers work. */
export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export type AvatarSlot = 1 | 2 | 3 | 4;

export interface PlayerProfile {
  id: string;
  name: string;
  /** Monkey avatar colour slot, maps to hud_badge_p1..p4. */
  avatar: AvatarSlot;
  createdAtMs: number;
}

export interface ScoreEntry {
  score: number;
  fitPoints: number;
  difficulty: string;
  atMs: number;
}

export interface PlayerStats {
  totalFitPoints: number;
  rank: RankId;
  roundsPlayed: number;
  /** Best score per game. */
  bestScore: Partial<Record<GameId, number>>;
  /** Best Fit Points earned in one round, per game. */
  bestFitPoints: Partial<Record<GameId, number>>;
  /** Top rounds per game, best first, capped at TOP_SCORES_PER_GAME. */
  topScores: Partial<Record<GameId, ScoreEntry[]>>;
}

export interface LeaderboardData {
  version: typeof SCHEMA_VERSION;
  activePlayerId: string;
  players: PlayerProfile[];
  stats: Record<string, PlayerStats>;
}

export interface RoundRecord {
  playerId: string;
  gameId: GameId;
  difficulty: string;
  score: number;
  fitPoints: number;
  meta?: Record<string, unknown>;
  atMs?: number;
}

export interface RoundRecordResult {
  recorded: boolean;
  playerId: string;
  previousRank: RankId;
  newRank: RankId;
  rankedUp: boolean;
  isNewPersonalBest: boolean;
  totalFitPoints: number;
  previousTotalFitPoints: number;
}

export interface StandingRow {
  position: number;
  player: PlayerProfile;
  totalFitPoints: number;
  rank: RankId;
  isActive: boolean;
  bestScore: Partial<Record<GameId, number>>;
}

/** Short family-friendly preset names for the TV picker (no typing needed). */
export const PRESET_NAMES: readonly string[] = ["Player 1", "Player 2", "Player 3", "Player 4", "Mum", "Dad", "Grandma", "Grandpa"];

function emptyStats(): PlayerStats {
  return { totalFitPoints: 0, rank: "rookie", roundsPlayed: 0, bestScore: {}, bestFitPoints: {}, topScores: {} };
}

function defaultData(): LeaderboardData {
  const players: PlayerProfile[] = [1, 2, 3, 4].map((n) => ({ id: "p" + n, name: "Player " + n, avatar: n as AvatarSlot, createdAtMs: 0 }));
  const stats: Record<string, PlayerStats> = {};
  for (const p of players) stats[p.id] = emptyStats();
  return { version: SCHEMA_VERSION, activePlayerId: "p1", players, stats };
}

export function sanitizeName(name: unknown, fallback = "Player"): string {
  if (typeof name !== "string") return fallback;
  const s = name.replace(/[\u0000-\u001f]/g, "").trim().slice(0, MAX_NAME_LENGTH);
  return s.length ? s : fallback;
}

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

function cleanStats(raw: unknown): PlayerStats {
  const s = emptyStats();
  if (!raw || typeof raw !== "object") return s;
  const o = raw as Record<string, unknown>;
  if (isNum(o.totalFitPoints)) s.totalFitPoints = Math.max(0, Math.floor(o.totalFitPoints));
  if (isNum(o.roundsPlayed)) s.roundsPlayed = Math.max(0, Math.floor(o.roundsPlayed));
  for (const g of GAME_IDS) {
    const b = (o.bestScore as Record<string, unknown> | undefined)?.[g];
    if (isNum(b)) s.bestScore[g] = b;
    const f = (o.bestFitPoints as Record<string, unknown> | undefined)?.[g];
    if (isNum(f)) s.bestFitPoints[g] = f;
    const list = (o.topScores as Record<string, unknown> | undefined)?.[g];
    if (Array.isArray(list)) {
      s.topScores[g] = list
        .filter((e): e is Record<string, unknown> => !!e && typeof e === "object" && isNum((e as Record<string, unknown>).score))
        .map((e) => ({
          score: e.score as number,
          fitPoints: isNum(e.fitPoints) ? e.fitPoints : 0,
          difficulty: typeof e.difficulty === "string" ? e.difficulty : "toddler_easy",
          atMs: isNum(e.atMs) ? e.atMs : 0,
        }))
        .sort((a, b) => b.score - a.score || b.fitPoints - a.fitPoints)
        .slice(0, TOP_SCORES_PER_GAME);
    }
  }
  s.rank = getRankForPoints(s.totalFitPoints).id;
  return s;
}

/** Validate and repair parsed data. Returns null when unusable. */
export function normalizeData(raw: unknown): LeaderboardData | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  if (o.version !== SCHEMA_VERSION || !Array.isArray(o.players)) return null;
  const players: PlayerProfile[] = [];
  const seen = new Set<string>();
  for (const p of o.players as unknown[]) {
    if (!p || typeof p !== "object") continue;
    const q = p as Record<string, unknown>;
    if (typeof q.id !== "string" || !q.id || seen.has(q.id)) continue;
    seen.add(q.id);
    const avatar = isNum(q.avatar) && q.avatar >= 1 && q.avatar <= 4 ? (Math.floor(q.avatar) as AvatarSlot) : (((players.length % 4) + 1) as AvatarSlot);
    players.push({ id: q.id, name: sanitizeName(q.name, "Player " + (players.length + 1)), avatar, createdAtMs: isNum(q.createdAtMs) ? q.createdAtMs : 0 });
    if (players.length >= MAX_PLAYERS) break;
  }
  if (players.length === 0) return null;
  const stats: Record<string, PlayerStats> = {};
  const rawStats = (o.stats && typeof o.stats === "object" ? o.stats : {}) as Record<string, unknown>;
  for (const p of players) stats[p.id] = cleanStats(rawStats[p.id]);
  const active = typeof o.activePlayerId === "string" && seen.has(o.activePlayerId) ? o.activePlayerId : players[0]!.id;
  return { version: SCHEMA_VERSION, activePlayerId: active, players, stats };
}

function browserStorage(): KeyValueStorage | null {
  try {
    const s = (globalThis as { localStorage?: KeyValueStorage }).localStorage;
    if (!s) return null;
    const probe = "__mm_probe__";
    s.setItem(probe, "1");
    s.removeItem(probe);
    return s;
  } catch {
    return null;
  }
}

/**
 * Versioned local Family Leaderboard. Never throws: when storage is missing,
 * blocked or corrupt it falls back to memory and default profiles.
 */
export class LeaderboardStore {
  private data: LeaderboardData;
  private readonly storage: KeyValueStorage | null;
  /** True when the last load found corrupt data and reset to defaults. */
  recoveredFromCorruption = false;
  readonly persistent: boolean;

  constructor(storage: KeyValueStorage | null = browserStorage()) {
    this.storage = storage;
    this.persistent = storage !== null;
    this.data = this.load();
  }

  private load(): LeaderboardData {
    if (!this.storage) return defaultData();
    let text: string | null = null;
    try {
      text = this.storage.getItem(STORAGE_KEY);
    } catch {
      return defaultData();
    }
    if (text === null) return defaultData();
    try {
      const parsed = normalizeData(JSON.parse(text));
      if (parsed) return parsed;
    } catch {
      // fall through
    }
    this.recoveredFromCorruption = true;
    return defaultData();
  }

  private save(): void {
    if (!this.storage) return;
    try {
      this.storage.setItem(STORAGE_KEY, JSON.stringify(this.data));
    } catch {
      // quota or blocked: keep memory copy
    }
  }

  /** Snapshot (deep copy). */
  snapshot(): LeaderboardData {
    return JSON.parse(JSON.stringify(this.data)) as LeaderboardData;
  }

  players(): PlayerProfile[] {
    return this.data.players.map((p) => ({ ...p }));
  }

  getPlayer(id: string): PlayerProfile | null {
    const p = this.data.players.find((x) => x.id === id);
    return p ? { ...p } : null;
  }

  activePlayer(): PlayerProfile {
    return { ...this.data.players.find((p) => p.id === this.data.activePlayerId)! };
  }

  setActivePlayer(id: string): boolean {
    if (!this.data.players.some((p) => p.id === id)) return false;
    this.data.activePlayerId = id;
    this.save();
    return true;
  }

  /** Cycle the active player forwards (+1) or backwards (-1). */
  cycleActivePlayer(dir: 1 | -1 = 1): PlayerProfile {
    const ids = this.data.players.map((p) => p.id);
    const i = ids.indexOf(this.data.activePlayerId);
    const next = ids[(i + dir + ids.length) % ids.length]!;
    this.setActivePlayer(next);
    return this.activePlayer();
  }

  statsFor(id: string): PlayerStats {
    return JSON.parse(JSON.stringify(this.data.stats[id] ?? emptyStats())) as PlayerStats;
  }

  addPlayer(name: string, avatar?: AvatarSlot): PlayerProfile | null {
    if (this.data.players.length >= MAX_PLAYERS) return null;
    let n = 1;
    while (this.data.players.some((p) => p.id === "p" + n)) n++;
    const p: PlayerProfile = {
      id: "p" + n,
      name: sanitizeName(name, "Player " + n),
      avatar: avatar ?? ((((this.data.players.length) % 4) + 1) as AvatarSlot),
      createdAtMs: Date.now(),
    };
    this.data.players.push(p);
    this.data.stats[p.id] = emptyStats();
    this.save();
    return { ...p };
  }

  renamePlayer(id: string, name: string): boolean {
    const p = this.data.players.find((x) => x.id === id);
    if (!p) return false;
    p.name = sanitizeName(name, p.name);
    this.save();
    return true;
  }

  setAvatar(id: string, avatar: AvatarSlot): boolean {
    const p = this.data.players.find((x) => x.id === id);
    if (!p || ![1, 2, 3, 4].includes(avatar)) return false;
    p.avatar = avatar;
    this.save();
    return true;
  }

  /** Step a player's name through PRESET_NAMES (TV-friendly, no typing). */
  cycleName(id: string, dir: 1 | -1 = 1): string | null {
    const p = this.data.players.find((x) => x.id === id);
    if (!p) return null;
    const i = PRESET_NAMES.indexOf(p.name);
    const next = i < 0 ? (dir === 1 ? 0 : PRESET_NAMES.length - 1) : (i + dir + PRESET_NAMES.length) % PRESET_NAMES.length;
    p.name = PRESET_NAMES[next]!;
    this.save();
    return p.name;
  }

  cycleAvatar(id: string): AvatarSlot | null {
    const p = this.data.players.find((x) => x.id === id);
    if (!p) return null;
    p.avatar = ((p.avatar % 4) + 1) as AvatarSlot;
    this.save();
    return p.avatar;
  }

  /**
   * Record a completed round for a player. Adds Fit Points to lifetime total,
   * recomputes rank, updates per-game bests and the capped top-scores list.
   * Unknown player ids fall back to the active player.
   */
  recordRound(rec: RoundRecord): RoundRecordResult {
    const player = this.data.players.find((p) => p.id === rec.playerId) ?? this.activePlayer();
    const stats = (this.data.stats[player.id] ??= emptyStats());
    const fit = isNum(rec.fitPoints) ? Math.max(0, Math.floor(rec.fitPoints)) : 0;
    const score = isNum(rec.score) ? rec.score : 0;
    const prevTotal = stats.totalFitPoints;
    const previousRank = getRankForPoints(prevTotal).id;
    stats.totalFitPoints = prevTotal + fit;
    stats.roundsPlayed++;
    const newRank = getRankForPoints(stats.totalFitPoints).id;
    stats.rank = newRank;

    const game = rec.gameId;
    const prevBest = stats.bestScore[game];
    const isNewPersonalBest = prevBest === undefined || score > prevBest;
    if (prevBest === undefined || score > prevBest) stats.bestScore[game] = score;
    const prevFp = stats.bestFitPoints[game];
    if (prevFp === undefined || fit > prevFp) stats.bestFitPoints[game] = fit;
    const list = stats.topScores[game] ?? [];
    list.push({ score, fitPoints: fit, difficulty: rec.difficulty, atMs: rec.atMs ?? Date.now() });
    list.sort((a, b) => b.score - a.score || b.fitPoints - a.fitPoints || a.atMs - b.atMs);
    stats.topScores[game] = list.slice(0, TOP_SCORES_PER_GAME);
    this.save();

    return {
      recorded: true,
      playerId: player.id,
      previousRank,
      newRank,
      rankedUp: didRankUp(prevTotal, stats.totalFitPoints),
      isNewPersonalBest,
      totalFitPoints: stats.totalFitPoints,
      previousTotalFitPoints: prevTotal,
    };
  }

  /** Family members ranked by lifetime Fit Points (ties: earlier profile first). */
  standings(): StandingRow[] {
    return this.data.players
      .map((p, i) => ({ p, i, s: this.data.stats[p.id] ?? emptyStats() }))
      .sort((a, b) => b.s.totalFitPoints - a.s.totalFitPoints || a.i - b.i)
      .map((x, idx) => ({
        position: idx + 1,
        player: { ...x.p },
        totalFitPoints: x.s.totalFitPoints,
        rank: getRankForPoints(x.s.totalFitPoints).id,
        isActive: x.p.id === this.data.activePlayerId,
        bestScore: { ...x.s.bestScore },
      }));
  }

  /** Top rounds for one game across the family. */
  topScoresForGame(game: GameId): { player: PlayerProfile; entry: ScoreEntry }[] {
    const out: { player: PlayerProfile; entry: ScoreEntry }[] = [];
    for (const p of this.data.players) for (const e of this.data.stats[p.id]?.topScores[game] ?? []) out.push({ player: { ...p }, entry: { ...e } });
    return out.sort((a, b) => b.entry.score - a.entry.score || b.entry.fitPoints - a.entry.fitPoints).slice(0, TOP_SCORES_PER_GAME);
  }

  /** Dev/testing: wipe everything back to the four default profiles. */
  reset(): void {
    this.data = defaultData();
    this.recoveredFromCorruption = false;
    try {
      this.storage?.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
  }
}
