/** Versioned localStorage key for Fruit Splash saved data. */
export const STORAGE_KEY = "fruit_splash_v1";

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

interface SavedV1 {
  version: 1;
  arcadeBest: number;
}

function defaultStorage(): StorageLike | null {
  try {
    const s = (globalThis as { localStorage?: StorageLike }).localStorage;
    return s ?? null;
  } catch {
    return null; // access can throw in private browsing / blocked storage
  }
}

function cleanScore(v: unknown): number {
  return typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
}

/**
 * Safe best-score store. Falls back to memory when localStorage is missing,
 * throws, or holds corrupt data, so the game never breaks because of storage.
 */
export class BestScoreStore {
  private readonly storage: StorageLike | null;
  private memoryBest = 0;

  constructor(storage: StorageLike | null = defaultStorage()) {
    this.storage = storage;
  }

  getBest(): number {
    let stored = 0;
    if (this.storage) {
      try {
        const raw = this.storage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<SavedV1>;
          if (parsed && parsed.version === 1) stored = cleanScore(parsed.arcadeBest);
        }
      } catch {
        stored = 0;
      }
    }
    return Math.max(stored, this.memoryBest);
  }

  /** Saves score if it beats the best. Returns true when it is a new best. */
  submit(score: number): boolean {
    const s = cleanScore(score);
    if (s <= this.getBest()) return false;
    this.memoryBest = s;
    if (this.storage) {
      try {
        const data: SavedV1 = { version: 1, arcadeBest: s };
        this.storage.setItem(STORAGE_KEY, JSON.stringify(data));
      } catch {
        /* keep memory copy */
      }
    }
    return true;
  }
}
