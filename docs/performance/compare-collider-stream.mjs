import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const require = createRequire(path.join(root, 'frontend/package.json'));
const ts = require('typescript');
const file = 'frontend/src/features/planet/objects/rendering/objectColliderStream.ts';
const reference = execFileSync('git', ['show', `HEAD:${file}`], { cwd: root, encoding: 'utf8' });
const current = fs.readFileSync(path.join(root, file), 'utf8');
const load = async (source) => {
  const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
  return (await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`)).ObjectColliderStream;
};
const types = { before: await load(reference), after: await load(current) };
const rows = [];
for (const registered of [1000, 5000, 10000, 25000]) {
  const row = { registered };
  for (const [label, Stream] of Object.entries(types)) {
    const stream = new Stream(() => {});
    const items = Array.from({ length: registered }, (_, index) => {
      const y = 1 - 2 * (index + 0.5) / registered;
      const angle = index * Math.PI * (3 - Math.sqrt(5));
      const radius = Math.sqrt(1 - y * y);
      return { position: [500 * radius * Math.cos(angle), 500 * y, 500 * radius * Math.sin(angle)], radius: 2, create: () => ({}) };
    });
    stream.register(items);
    const anchor = [0, 500, 0];
    let prepared = false;
    for (let i = 0; i < 10_000 && !prepared; i++) prepared = stream.update(anchor);
    if (!prepared) throw new Error(`${label}/${registered}: collider preparation did not complete`);
    for (let i = 0; i < 150; i++) stream.update(anchor);
    const samples = [];
    for (let i = 0; i < 500; i++) {
      const at = performance.now();
      stream.update(anchor);
      samples.push(performance.now() - at);
    }
    samples.sort((a, b) => a - b);
    row[label] = { p50Ms: samples[249], p95Ms: samples[474], maxMs: samples[499], stats: stream.stats ?? null };
  }
  rows.push(row);
}
const report = {
  measuredAt: new Date().toISOString(), node: process.version,
  referenceCommit: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(),
  scenario: 'Stationary anchor on radius-500 sphere; no-op create/remove; fully prepare colliders, then 150 warmup + 500 samples; isolated Node comparison, not in-game CPU',
  rows,
};
fs.writeFileSync(path.join(root, 'docs/performance/collider-stream-comparison.json'), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report, null, 2));
