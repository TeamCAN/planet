/** Spread periodic scene rendering without lowering the average 20Hz cadence. */
export class RearViewUpdateSchedule {
  private nextAt = -Infinity;
  private hasImage = false;
  private deferred = false;
  private readonly intervalMs: number;
  constructor(intervalMs: number) { this.intervalMs = intervalMs; }
  needsUpdate(now: number): boolean { return now >= this.nextAt; }
  shouldUpdate(now: number, busy: boolean): boolean {
    if (!this.needsUpdate(now)) return false;
    if (busy && this.hasImage && !this.deferred && now - this.nextAt <= this.intervalMs / 2) {
      this.deferred = true; return false;
    }
    return true;
  }
  didUpdate(now: number): void {
    this.nextAt += this.intervalMs;
    if (!Number.isFinite(this.nextAt) || this.nextAt <= now) this.nextAt = now + this.intervalMs;
    this.hasImage = true; this.deferred = false;
  }
  invalidate(): void { this.nextAt = -Infinity; this.hasImage = false; this.deferred = false; }
}

let staggeringEnabled = true;
export function rearViewStaggeringEnabled(): boolean { return staggeringEnabled; }
/** Isolated A/B harness override, restored on cleanup. */
export function setRearViewStaggeringEnabled(value: boolean): void { staggeringEnabled = value; }
