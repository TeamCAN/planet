const CAPTURE_WINDOW_MS = 60_000;
const MAX_FRAMES = 20_000;
const MAX_EVENTS = 30_000;
const MAX_SAMPLES = 8192;

class Ring<T> {
  private values: T[] = [];
  private next = 0;
  private readonly capacity: number;

  constructor(capacity: number) { this.capacity = capacity; }

  push(value: T): void {
    if (this.values.length < this.capacity) this.values.push(value);
    else this.values[this.next] = value;
    this.next = (this.next + 1) % this.capacity;
  }

  read(): T[] {
    return this.values.length < this.capacity
      ? [...this.values]
      : [...this.values.slice(this.next), ...this.values.slice(0, this.next)];
  }

  clear(): void { this.values = []; this.next = 0; }
}

export interface CpuSectionStats {
  total: number;
  p95: number;
  calls: number;
  callP95: number;
  callMax: number;
}

export interface CpuScope {
  readonly name: string;
  readonly startedAt: number;
  readonly frameId: number | null;
  readonly parent: CpuScope | null;
  readonly session: number;
  childMs: number;
}

interface FrameSection {
  inclusiveMs: number;
  selfMs: number | null;
  calls: number;
  callMaxMs: number;
}

interface CapturedFrame {
  frameId: number;
  startedAt: number;
  cpuMs: number;
  sections: Record<string, FrameSection>;
  counters: Record<string, number>;
}

interface CapturedEvent {
  name: string;
  startedAt: number;
  elapsedMs: number;
  selfMs: number;
  frameId: number | null;
  parent: string | null;
  kind: 'scope' | 'task' | 'marker';
  data?: Record<string, number | string>;
}

const sectionTotals = new Map<string, number>();
const sectionValues = new Map<string, number>();
const sectionSamples = new Map<string, Ring<number>>();
const callStats = new Map<string, { samples: Ring<number>; calls: number; max: number }>();
const frameSections = new Map<string, FrameSection>();
const counterTotals = new Map<string, number>();
const counterValues = new Map<string, number>();
const gauges = new Map<string, number>();
const frames = new Ring<CapturedFrame>(MAX_FRAMES);
const events = new Ring<CapturedEvent>(MAX_EVENTS);
let active = false;
let frameOpen = false;
let sampledFrames = 0;
let frameId = 0;
let frameStartedAt = 0;
let session = 0;
let currentScope: CpuScope | null = null;

export function setCpuFrameProfilerActive(value: boolean): void {
  active = value;
  frameOpen = false;
  session += 1;
  currentScope = null;
  sectionTotals.clear();
  sectionValues.clear();
  sectionSamples.clear();
  callStats.clear();
  frameSections.clear();
  counterTotals.clear();
  counterValues.clear();
  gauges.clear();
  frames.clear();
  events.clear();
  sampledFrames = 0;
  frameId = 0;
}

export function isCpuFrameProfilerActive(): boolean { return active; }
export function getCpuProfilerSession(): number { return session; }
export function recordCpuMarker(name: string, data: Record<string, number | string>): void {
  if (!active) return;
  events.push({ name, data, startedAt: performance.now(), elapsedMs: 0, selfMs: 0,
    frameId: frameOpen ? frameId : null, parent: null, kind: 'marker' });
}

export function beginCpuFrame(): void {
  if (!active) return;
  sectionValues.clear();
  counterValues.clear();
  frameSections.clear();
  frameId += 1;
  frameStartedAt = performance.now();
  frameOpen = true;
}

function recordSection(name: string, elapsedMs: number, selfMs: number | null): void {
  if (!active || !frameOpen || !Number.isFinite(elapsedMs) || elapsedMs < 0) return;
  sectionValues.set(name, (sectionValues.get(name) ?? 0) + elapsedMs);
  let stats = callStats.get(name);
  if (!stats) {
    stats = { samples: new Ring(MAX_SAMPLES), calls: 0, max: 0 };
    callStats.set(name, stats);
  }
  stats.samples.push(elapsedMs);
  stats.calls += 1;
  stats.max = Math.max(stats.max, elapsedMs);
  const section = frameSections.get(name);
  if (section) {
    section.inclusiveMs += elapsedMs;
    section.selfMs = section.selfMs === null || selfMs === null ? null : section.selfMs + selfMs;
    section.calls += 1;
    section.callMaxMs = Math.max(section.callMaxMs, elapsedMs);
  } else {
    frameSections.set(name, { inclusiveMs: elapsedMs, selfMs, calls: 1, callMaxMs: elapsedMs });
  }
}

export function recordCpuSection(name: string, elapsedMs: number): void {
  recordSection(name, elapsedMs, null);
}

// 동기 중첩 구간만 연결하고 프레임 밖 작업은 별도 타임라인에 기록
export function beginCpuSection(name: string): CpuScope | null {
  if (!active) return null;
  const scope: CpuScope = {
    name, startedAt: performance.now(), frameId: frameOpen ? frameId : null,
    parent: currentScope, session, childMs: 0,
  };
  currentScope = scope;
  return scope;
}

export function endCpuSection(scope: CpuScope | null): void {
  if (!scope || !active || scope.session !== session) return;
  if (currentScope !== scope) throw new Error('CPU scopes must end in reverse order');
  const elapsedMs = performance.now() - scope.startedAt;
  const selfMs = Math.max(0, elapsedMs - scope.childMs);
  currentScope = scope.parent;
  if (scope.parent) scope.parent.childMs += elapsedMs;
  if (scope.frameId !== null && frameOpen && scope.frameId === frameId) {
    recordSection(scope.name, elapsedMs, selfMs);
  }
  events.push({
    name: scope.name, startedAt: scope.startedAt, elapsedMs, selfMs,
    frameId: scope.frameId, parent: scope.parent?.name ?? null, kind: 'scope',
  });
}

// await 대기 시간과 프레임 합계를 분리한 외부 작업 기록
export function recordCpuTask(name: string, startedAt: number, elapsedMs: number, data?: Record<string, number | string>): void {
  if (!active || !Number.isFinite(startedAt) || !Number.isFinite(elapsedMs) || elapsedMs < 0) return;
  events.push({ name, startedAt, elapsedMs, selfMs: elapsedMs, frameId: null, parent: null, kind: 'task', ...(data ? { data } : {}) });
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
  const cpuMs = performance.now() - frameStartedAt;
  sampledFrames += 1;
  for (const [name, samples] of sectionSamples) samples.push(sectionValues.get(name) ?? 0);
  for (const [name, elapsedMs] of sectionValues) {
    sectionTotals.set(name, (sectionTotals.get(name) ?? 0) + elapsedMs);
    if (!sectionSamples.has(name)) {
      const samples = new Ring<number>(MAX_SAMPLES);
      for (let i = 0; i < Math.min(sampledFrames - 1, MAX_SAMPLES - 1); i += 1) samples.push(0);
      samples.push(elapsedMs);
      sectionSamples.set(name, samples);
    }
  }
  for (const [name, value] of counterValues) {
    counterTotals.set(name, (counterTotals.get(name) ?? 0) + value);
  }
  frames.push({
    frameId, startedAt: frameStartedAt, cpuMs,
    sections: Object.fromEntries(frameSections), counters: Object.fromEntries(counterValues),
  });
  frameOpen = false;
}

function p95(samples: number[]): number {
  samples.sort((a, b) => a - b);
  return samples[Math.max(0, Math.ceil(samples.length * 0.95) - 1)] ?? 0;
}

export function takeCpuSectionStats(): Map<string, CpuSectionStats> {
  const result = new Map<string, CpuSectionStats>();
  for (const [name, samples] of sectionSamples) {
    const stats = callStats.get(name);
    result.set(name, {
      total: sectionTotals.get(name) ?? 0, p95: p95(samples.read()),
      calls: stats?.calls ?? 0, callP95: p95(stats?.samples.read() ?? []), callMax: stats?.max ?? 0,
    });
  }
  sectionTotals.clear();
  sectionSamples.clear();
  callStats.clear();
  sampledFrames = 0;
  return result;
}

export function takeCpuCounterTotals(): Map<string, number> {
  const result = new Map(counterTotals);
  counterTotals.clear();
  return result;
}

export function readCpuGauge(name: string): number { return gauges.get(name) ?? 0; }

export function readCpuProfileCapture(metadata: Record<string, unknown> = {}) {
  const capturedAt = performance.now();
  const cutoff = capturedAt - CAPTURE_WINDOW_MS;
  return {
    version: 1,
    capturedAt: new Date().toISOString(),
    timeOrigin: performance.timeOrigin,
    windowMs: CAPTURE_WINDOW_MS,
    limits: { frames: MAX_FRAMES, events: MAX_EVENTS, intervalSamples: MAX_SAMPLES },
    metadata,
    gauges: Object.fromEntries(gauges),
    frames: frames.read().filter((frame) => frame.startedAt >= cutoff),
    events: events.read().filter((event) => event.startedAt >= cutoff),
  };
}
