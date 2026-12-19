import { TUNABLES } from "./tunables.ts";

const L = TUNABLES.lives;

export interface HitResult {
  lostLife: boolean;
  gameOver: boolean;
  lastLife: boolean;
}

/** 3 hearts. Only a big crash (snowplough) costs one. */
export class Lives {
  count: number = L.start;
  private invulnMs = 0;

  get invulnerable(): boolean {
    return this.invulnMs > 0;
  }

  get gameOver(): boolean {
    return this.count <= 0;
  }

  get lastLife(): boolean {
    return this.count === 1;
  }

  /** A direct hit costs a life regardless of obstacle type. */
  loseLife(): HitResult {
    const none = { lostLife: false, gameOver: this.gameOver, lastLife: this.lastLife };
    if (this.invulnerable || this.gameOver) return none;
    this.count -= 1;
    this.invulnMs = L.invuln_ms;
    return { lostLife: true, gameOver: this.gameOver, lastLife: this.lastLife };
  }

  hit(kind: string): HitResult {
    const none = { lostLife: false, gameOver: this.gameOver, lastLife: this.lastLife };
    if (kind !== "snowplow" || this.invulnerable || this.gameOver) return none;
    this.count -= 1;
    this.invulnMs = L.invuln_ms;
    return { lostLife: true, gameOver: this.gameOver, lastLife: this.lastLife };
  }

  heart(): boolean {
    if (this.count >= L.heart_pickup.cap || this.gameOver) return false;
    this.count += L.heart_pickup.value;
    return true;
  }

  update(dtMs: number): void {
    this.invulnMs = Math.max(0, this.invulnMs - dtMs);
  }

  reset(): void {
    this.count = L.start;
    this.invulnMs = 0;
  }
}
