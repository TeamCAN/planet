// 갱신 중 도착한 brush가 이미 샘플링한 행을 다시 무효화하는 제한 작업 큐
export class DirtyRowRefresh {
  private dirty: Uint8Array;
  private remaining: number;
  private cursor = 0;
  constructor(size: number) { this.dirty = new Uint8Array(size).fill(1); this.remaining = size; }
  invalidate(start = 0, end = this.dirty.length): void {
    for (let row = Math.max(0, start); row < Math.min(end, this.dirty.length); row++) {
      if (!this.dirty[row]) { this.dirty[row] = 1; this.remaining++; }
    }
  }
  advance(limit: number, sample: (row: number) => void, now = () => performance.now()): boolean {
    const started = now();
    let processed = 0, inspected = 0;
    while (this.remaining && processed < limit && inspected < this.dirty.length) {
      if (processed > 0 && now() - started >= 2) break;
      const row = this.cursor++ % this.dirty.length;
      inspected++;
      if (!this.dirty[row]) continue;
      this.dirty[row] = 0; this.remaining--; processed++;
      sample(row);
    }
    return this.remaining === 0;
  }
}
