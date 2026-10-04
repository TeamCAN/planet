import assert from 'node:assert/strict';

const storage = new Map<string, string>();
let frameCallback: FrameRequestCallback | null = null;
Object.defineProperty(globalThis, 'location', { configurable: true, value: { search: '?loadingMetrics' } });
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => { storage.set(key, value); },
    removeItem: (key: string) => { storage.delete(key); },
  },
});
Object.defineProperty(globalThis, 'requestAnimationFrame', {
  configurable: true,
  value: (callback: FrameRequestCallback) => { frameCallback = callback; return 1; },
});
const info = console.info;
console.info = () => undefined;
const table = console.table;
console.table = () => undefined;

const {
  beginLoadingSegment, cancelLoadingSegment, clearLoadingRuns, endLoadingSegment,
  compareLoadingRuns, markLoading, readLoadingRuns, summarizeLoadingRuns,
} = await import('@/global/utils/loadingMetrics');
type LoadingRun = import('@/global/utils/loadingMetrics').LoadingRun;

const runFrame = (at: number) => {
  const callback = frameCallback;
  frameCallback = null;
  callback?.(at);
};

// 단계는 구간마다 한 번만 기록되고 조건은 누적된다.
const startedAt = performance.now();
beginLoadingSegment('select', { auth: 'guest' }, startedAt);
runFrame(startedAt + 16);
runFrame(startedAt + 32);
runFrame(startedAt + 112);
markLoading('geometry-start');
markLoading('geometry-start');
markLoading('geometry-worker-done', { geometry: 'cache' });
endLoadingSegment('select');
let runs = readLoadingRuns();
assert.equal(runs.length, 1);
assert.deepEqual(runs[0].steps.map((step) => step.name), ['geometry-start', 'geometry-worker-done']);
assert.deepEqual(runs[0].context, { auth: 'guest', geometry: 'cache' });
assert.equal(runs[0].framesOver50Ms, 1, 'Only the 80ms frame exceeds the limit');
assert.equal(runs[0].worstFrameMs, 80);
runFrame(startedAt + 128);
assert.equal(frameCallback, null, 'Frame monitoring stops once no segment is active');

// 종료 뒤에는 기다리던 단계만 받고, 그 단계가 총 시간을 늘리지 않는다.
beginLoadingSegment('entry', {}, 0);
endLoadingSegment('entry', { auth: 'none' }, ['entry-images-loaded']);
assert.equal(readLoadingRuns().length, 1, 'The run waits for the awaited step');
markLoading('entry-launch');
markLoading('entry-images-loaded');
runs = readLoadingRuns();
assert.equal(runs.length, 2);
assert.deepEqual(runs[1].steps.map((step) => step.name), ['entry-images-loaded']);
assert.ok(runs[1].steps[0].atMs >= runs[1].totalMs);

beginLoadingSegment('landing');
cancelLoadingSegment('landing');
markLoading('flight-start');
endLoadingSegment('landing');
assert.equal(readLoadingRuns().length, 2, 'Cancelled segments leave no run');

const run = (totalMs: number, deltaMs: number, hidden = false): LoadingRun => ({
  segment: 'landing', recordedAt: 0, totalMs, steps: [{ name: 'flight-end', atMs: deltaMs, deltaMs }],
  framesOver50Ms: 2, worstFrameMs: 60, hidden, context: { planet: 'snow' }, resources: {},
});
assert.deepEqual(summarizeLoadingRuns([run(100, 10), run(300, 30), run(200, 20), run(9000, 900, true)]), [
  { group: 'landing planet=snow', runs: 3, totalMs: 200, framesOver50Ms: 2, 'flight-end': 20 },
]);

// 개선 전·후 기록을 단계별 완료 시간 중앙값으로 비교하고, 한쪽에만 있는 단계는 '-'로 둔다
const beforeRuns = [run(100, 10), run(300, 30), run(200, 20)];
const afterRuns = [run(80, 5), { ...run(60, 4), steps: [{ name: 'flight-end', atMs: 4, deltaMs: 4 }, { name: 'reveal', atMs: 9, deltaMs: 5 }] }];
assert.deepEqual(compareLoadingRuns(JSON.stringify(beforeRuns), afterRuns), [
  { segment: 'landing', step: 'TOTAL (runs 3→2)', beforeMs: 200, afterMs: 70, diffMs: -130 },
  { segment: 'landing', step: 'framesOver50Ms', beforeMs: 2, afterMs: 2, diffMs: 0 },
  { segment: 'landing', step: 'flight-end', beforeMs: 20, afterMs: 4.5, diffMs: -15.5 },
  { segment: 'landing', step: 'reveal', beforeMs: '-', afterMs: 9, diffMs: '-' },
]);

clearLoadingRuns();
assert.equal(readLoadingRuns().length, 0);
console.info = info;
console.table = table;
console.log('loading metrics tests passed');
