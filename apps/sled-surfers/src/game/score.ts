import { SCORE } from "./config.ts";

export class Score {
  coins = 0;
  gems = 0;
  distance = 0;
  best: number;
  /** True once this run has passed the best distance it started with. */
  newBest = false;
  private readonly startBest: number;

  constructor(best = 0) {
    this.best = best;
    this.startBest = best;
  }

  collect(kind: "coin" | "gem"): void {
    if (kind === "coin") this.coins += 1;
    else this.gems += 1;
  }

  get points(): number {
    return this.coins * SCORE.coin + this.gems * SCORE.gem;
  }

  get metres(): number {
    return Math.floor(this.distance);
  }

  advance(metres: number): void {
    this.distance += metres;
    if (this.metres > this.best) {
      this.best = this.metres;
      if (this.startBest > 0 || this.metres > 0) this.newBest = this.startBest > 0;
    }
  }

  resetRun(): void {
    this.coins = 0;
    this.gems = 0;
    this.distance = 0;
    this.newBest = false;
  }
}
