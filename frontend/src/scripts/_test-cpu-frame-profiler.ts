import assert from 'node:assert/strict';
import {
  beginCpuFrame, beginCpuSection, endCpuSection, finishCpuFrame,
  readCpuProfileCapture, recordCpuCounter, recordCpuSection, recordCpuTask,
  setCpuFrameProfilerActive, takeCpuCounterTotals, takeCpuSectionStats,
} from '../global/utils/cpuFrameProfiler';

let now = 0;
const originalPerformance = globalThis.performance;
Object.defineProperty(globalThis, 'performance', {
  configurable: true, value: { now: () => now, timeOrigin: 1_000 },
});

try {
  setCpuFrameProfilerActive(true);
  beginCpuFrame();
  const parent = beginCpuSection('render');
  now = 2;
  const child = beginCpuSection('shadow');
  now = 5;
  endCpuSection(child);
  now = 9;
  endCpuSection(parent);
  recordCpuCounter('draws', 4);
  finishCpuFrame();
  let capture = readCpuProfileCapture();
  assert.equal(capture.frames[0].sections.render.inclusiveMs, 9);
  assert.equal(capture.frames[0].sections.render.selfMs, 6);
  assert.equal(capture.frames[0].sections.shadow.selfMs, 3);
  assert.equal(capture.events[0].parent, 'render');
  assert.equal(capture.events[0].frameId, 1);
  assert.equal(capture.frames[0].cpuMs, 9);
  assert.equal(takeCpuCounterTotals().get('draws'), 4);
  assert.equal(takeCpuCounterTotals().size, 0);
  takeCpuSectionStats();
  assert.equal(readCpuProfileCapture().frames.length, 1, 'UI statistics must not consume capture history');

  for (let frame = 0; frame < 100; frame += 1) {
    beginCpuFrame();
    if (frame === 99) {
      recordCpuSection('rare', 8);
      recordCpuSection('rare', 12);
    }
    finishCpuFrame();
  }
  const stats = takeCpuSectionStats().get('rare')!;
  assert.equal(stats.p95, 0, 'Frame distribution includes non-executing frames');
  assert.equal(stats.callP95, 12, 'Call distribution excludes non-executing frames');
  assert.equal(stats.calls, 2);
  assert.equal(stats.total, 20);
  assert.equal(stats.callMax, 12);
  capture = readCpuProfileCapture();
  assert.equal(capture.frames.at(-1)!.sections.rare.callMaxMs, 12);

  const beforeTasks = capture.frames.length;
  const task = beginCpuSection('outside frame');
  now += 7;
  endCpuSection(task);
  recordCpuTask('async submit', now, 2);
  assert.equal(takeCpuSectionStats().size, 0, 'External work must not enter frame totals');
  capture = readCpuProfileCapture();
  assert.equal(capture.frames.length, beforeTasks);
  assert.equal(capture.events.at(-1)!.frameId, null);
  assert.equal(capture.events.at(-2)!.elapsedMs, 7);

  now = 60_010;
  assert.equal(readCpuProfileCapture().frames.length, 0, 'Capture only exports the latest sixty seconds');
  setCpuFrameProfilerActive(true);
  for (let i = 0; i < 20_005; i += 1) { beginCpuFrame(); finishCpuFrame(); }
  capture = readCpuProfileCapture();
  assert.equal(capture.frames.length, capture.limits.frames);
  assert.equal(capture.frames[0].frameId, 6);
  assert.equal(capture.frames.at(-1)!.frameId, 20_005);
  for (let i = 0; i < 30_005; i += 1) recordCpuTask('bounded', now, i);
  assert.equal(readCpuProfileCapture().events[0].elapsedMs, 5);
  assert.equal(readCpuProfileCapture().events.length, capture.limits.events);

  const stale = beginCpuSection('stale');
  setCpuFrameProfilerActive(false);
  setCpuFrameProfilerActive(true);
  endCpuSection(stale);
  assert.equal(readCpuProfileCapture().events.length, 0, 'Scopes cannot cross profiler sessions');
  setCpuFrameProfilerActive(false);
  beginCpuFrame();
  recordCpuSection('disabled', 10);
  recordCpuTask('disabled', now, 10);
  finishCpuFrame();
  assert.equal(beginCpuSection('disabled'), null);
  assert.equal(readCpuProfileCapture().frames.length, 0);
  assert.equal(readCpuProfileCapture().events.length, 0);
  console.log('CPU profiler: nesting, sparse calls, timeline isolation, retention, bounded rings and session reset passed.');
} finally {
  setCpuFrameProfilerActive(false);
  Object.defineProperty(globalThis, 'performance', { configurable: true, value: originalPerformance });
}
