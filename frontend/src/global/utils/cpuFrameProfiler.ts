const sectionTotals = new Map<string, number>();
const sectionValues = new Map<string, number>();
const sectionSamples = new Map<string, number[]>();
const counterTotals = new Map<string, number>();
const counterValues = new Map<string, number>();
const gauges = new Map<string, number>();
let active = false;
let frameOpen = false;
let sampledFrames = 0;

export function setCpuFrameProfilerActive(value: boolean): void {
  active = value;
  frameOpen = false;
  sectionTotals.clear();
  sectionValues.clear();
  sectionSamples.clear();
  counterTotals.clear();
  counterValues.clear();
  gauges.clear();
  sampledFrames = 0;
}

export function isCpuFrameProfilerActive(): boolean {
  return active;
}

export function beginCpuFrame(): void {
  if (!active) return;
  sectionValues.clear();
  counterValues.clear();
  frameOpen = true;
}

export function recordCpuSection(name: string, elapsedMs: number): void {
  if (!active || !frameOpen) return;
  sectionValues.set(name, (sectionValues.get(name) ?? 0) + elapsedMs);
}

export function recordCpuCounter(name: string, value: number): void {
  if (!active || !frameOpen) return;
  counterValues.set(name, (counterValues.get(name) ?? 0) + value);
}

export function setCpuGauge(name: string, value: number): void {
  if (active) gauges.set(name, value);
}

export function finishCpuFrame(): void {
  if (!active || !frameOpen) return;
  sampledFrames += 1;
  for (const [name, samples] of sectionSamples) {
    samples.push(sectionValues.get(name) ?? 0);
  }
  for (const [name, elapsedMs] of sectionValues) {
    sectionTotals.set(name, (sectionTotals.get(name) ?? 0) + elapsedMs);
    if (!sectionSamples.has(name)) {
      sectionSamples.set(name, [...new Array<number>(sampledFrames - 1).fill(0), elapsedMs]);
    }
  }
  for (const [name, value] of counterValues) {
    counterTotals.set(name, (counterTotals.get(name) ?? 0) + value);
  }
  frameOpen = false;
}

export function takeCpuSectionStats(): Map<string, { total: number; p95: number }> {
  const result = new Map<string, { total: number; p95: number }>();
  for (const [name, samples] of sectionSamples) {
    const sorted = [...samples].sort((a, b) => a - b);
    result.set(name, {
      total: sectionTotals.get(name) ?? 0,
      p95: sorted[Math.max(0, Math.ceil(sorted.length * 0.95) - 1)] ?? 0,
    });
  }
  sectionTotals.clear();
  sectionSamples.clear();
  sampledFrames = 0;
  return result;
}

export function takeCpuCounterTotals(): Map<string, number> {
  const result = new Map(counterTotals);
  counterTotals.clear();
  return result;
}

export function readCpuGauge(name: string): number {
  return gauges.get(name) ?? 0;
}
