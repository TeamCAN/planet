import { readFile, writeFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';

const source = process.argv[2];
if (!source) throw new Error('Usage: node scripts/analyze-runtime-cpu.mjs <capture.json> [summary.json]');
const capture = JSON.parse(await readFile(source, 'utf8'));
const frames = capture.frames;
if (!Array.isArray(frames) || frames.length < 2) throw new Error('Capture needs at least two frames');
const mean = values => values.reduce((sum, value) => sum + value, 0) / values.length;
const percentile = (values, fraction) => [...values].sort((a, b) => a - b)[Math.floor((values.length - 1) * fraction)] ?? 0;
const stats = values => ({ mean: mean(values), p50: percentile(values, .5), p95: percentile(values, .95), p99: percentile(values, .99), max: percentile(values, 1) });
const sections = [...new Set(frames.flatMap(frame => Object.keys(frame.sections)))].map(name => ({
  name, ...stats(frames.map(frame => frame.sections[name]?.inclusiveMs ?? 0)),
  calls: frames.reduce((sum, frame) => sum + (frame.sections[name]?.calls ?? 0), 0),
})).sort((a, b) => b.mean - a.mean);
const durationMs = frames.at(-1).startedAt - frames[0].startedAt;
const events = capture.events ?? [];
const summary = {
  source: basename(source), capturedAt: capture.capturedAt, scene: capture.metadata?.scene,
  backend: capture.metadata?.backend, viewport: capture.metadata?.viewport,
  preset: capture.metadata?.graphics?.applied?.preset,
  frames: frames.length, durationMs, averageFps: 1000 * (frames.length - 1) / durationMs,
  cpuMs: stats(frames.map(frame => frame.cpuMs)),
  intervalMs: stats(frames.slice(1).map((frame, index) => frame.startedAt - frames[index].startedAt)),
  sections,
  slowFrames: [...frames].sort((a, b) => b.cpuMs - a.cpuMs).slice(0, 8).map(frame => ({
    frameId: frame.frameId, cpuMs: frame.cpuMs,
    sections: Object.fromEntries(Object.entries(frame.sections)
      .filter(([name, section]) => section.inclusiveMs > 2 && !name.includes('inclusive') && !name.includes('quad') && !name.includes('Other render'))
      .map(([name, section]) => [name, section.inclusiveMs])),
  })),
  eventCoverageMs: events.length ? events.at(-1).startedAt - events[0].startedAt : 0,
  limitations: [
    'Section scopes overlap; Render + post includes main rendering and CSM shadows. Do not sum parent and child scopes.',
    'GPU render monitor values are not validated whole-frame GPU timings.',
    'The bounded event ring can cover less time than the frame ring; slow render-object tasks also include nested render calls.',
    'This CPU capture cannot identify shader compilation, GPU waits, or GC as the cause of a long render by itself.',
  ],
};
const output = process.argv[3] ?? resolve('../docs/performance', basename(source, '.json') + '-summary.json');
await writeFile(output, JSON.stringify(summary, null, 2) + '\n');
console.log(JSON.stringify({ output, frames: summary.frames, averageFps: summary.averageFps, cpuMs: summary.cpuMs,
  topSections: sections.filter(section => !section.name.includes('inclusive')).slice(0, 12) }, null, 2));
