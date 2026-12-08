export function visualAnimationInterval(distanceSq: number): number {
  return distanceSq > 120 * 120 ? 1 / 15 : distanceSq > 60 * 60 ? 1 / 30 : 0;
}

/** Accumulates visual time only; callers keep physics and network updates outside this budget. */
export class VisualUpdateBudget {
  private elapsed = 0;
  consume(delta: number, interval: number, urgent = false): boolean {
    this.elapsed += Math.max(0, delta);
    if (!urgent && this.elapsed + 1e-8 < interval) return false;
    this.elapsed = interval > 0 && !urgent
      ? Math.max(0, this.elapsed - interval * Math.floor((this.elapsed + 1e-8) / interval)) : 0;
    return true;
  }
}
