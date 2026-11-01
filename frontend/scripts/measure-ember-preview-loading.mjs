// Compare the committed dev application against the current worktree application.
// Each sample uses a fresh Chrome profile; variants alternate to reduce time-order bias.
import { spawn, execFileSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, writeFile, symlink } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:net';
import { createHash } from 'node:crypto';

const frontend = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repository = resolve(frontend, '..');
const runs = Number(process.argv[process.argv.indexOf('--runs') + 1]) || 5;
const directory = await mkdtemp(join(tmpdir(), 'ember-preview-loading-ab-'));
const baselineRef = 'dev';
const changedFiles = execFileSync('git', ['diff', '--name-only', baselineRef, '--', 'frontend/src'], { cwd: repository, encoding: 'utf8' })
  .trim().split(/\r?\n/).filter(Boolean).map(name => name.replace(/^frontend\//, ''));
const reportPath = join(repository, 'docs/performance/ember-preview-loading-ab.json');
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const servers = [];
const sha256 = content => createHash('sha256').update(content).digest('hex');
const report = {
  measuredAt: new Date().toISOString(), baselineBranch: baselineRef,
  baselineRef: execFileSync('git', ['rev-parse', baselineRef], { cwd: repository, encoding: 'utf8' }).trim(),
  conditions: { planet: 'Ember', renderer: 'WebGPU', mode: 'Vite development', viewport: '960x640 DPR 1',
    network: 'offline session bypass', cache: 'fresh Chrome profile for each sample; OS/driver caches uncontrolled',
    dwellBeforeSelectMs: 1000, runsPerVariant: runs,
    baseline: 'Committed dev application sources, including the original sceneBatchPreparation; neither flicker fix is applied',
    after: 'Current worktree application sources, with both flicker fixes applied',
    order: 'before/after, after/before, alternating pairs',
    knownErrors: 'Previously documented destroyed ShadowMap/ShadowDepthTexture startup errors are recorded, not treated as timing failures' },
  sources: {}, samples: [],
};

async function freePort() {
  const server = createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return port;
}

async function snapshot(variant) {
  const root = join(directory, variant), target = join(root, 'frontend');
  await mkdir(target, { recursive: true });
  for (const name of ['src', 'build', 'vite.config.ts', 'index.html', 'package.json']) await cp(join(frontend, name), join(target, name), { recursive: true });
  if (existsSync(join(frontend, '.env'))) await cp(join(frontend, '.env'), join(target, '.env'));
  for (const name of ['node_modules', 'public']) await symlink(join(frontend, name), join(target, name), 'junction');
  await mkdir(join(root, 'backend/src/main'), { recursive: true });
  await symlink(join(repository, 'backend/src/main/resources'), join(root, 'backend/src/main/resources'), 'junction');
  const configPath = join(target, 'vite.config.ts');
  const config = await readFile(configPath, 'utf8');
  await writeFile(configPath, config.replace('export default defineConfig({', "export default defineConfig({\n  cacheDir: './.vite-cache',"));
  report.sources[variant] = {};
  for (const name of changedFiles) {
    const content = variant === 'before'
      ? execFileSync('git', ['show', `${baselineRef}:frontend/${name}`], { cwd: repository })
      : await readFile(join(frontend, name));
    await writeFile(join(target, name), content);
    report.sources[variant][name] = sha256(content);
  }
  const port = await freePort();
  const server = spawn(process.execPath, [join(target, 'node_modules/vite/bin/vite.js'), '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
    { cwd: target, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  servers.push(server);
  let output = '';
  server.stdout.on('data', chunk => { output += chunk; }); server.stderr.on('data', chunk => { output += chunk; });
  const origin = `http://127.0.0.1:${port}`;
  for (let attempt = 0; attempt < 150; attempt++) {
    try { if ((await fetch(origin)).ok) return origin; } catch { /* Starting. */ }
    await delay(200);
  }
  throw new Error(`Vite startup failed: ${output}`);
}

const median = values => {
  const sorted = [...values].sort((a, b) => a - b), middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};
try {
  const origins = { before: await snapshot('before'), after: await snapshot('after') };
  for (let pair = 0; pair < runs; pair++) {
    for (const variant of pair % 2 ? ['after', 'before'] : ['before', 'after']) {
      console.log(`Sample ${pair + 1}/${runs}: ${variant}`);
      const child = spawn(process.execPath, [join(frontend, 'scripts/test-planet-reentry-browser.mjs'), '--cycles', '1', '--loading-only'],
        { cwd: frontend, env: { ...process.env, AUDIT_ORIGIN: origins[variant] }, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
      let output = '';
      child.stdout.on('data', chunk => { output += chunk; }); child.stderr.on('data', chunk => { output += chunk; });
      const code = await new Promise(resolve => child.once('exit', resolve));
      const sample = JSON.parse(await readFile(join(repository, 'backend/build/planet-reentry-ember-webgpu.json'), 'utf8'));
      report.samples.push({ pair: pair + 1, variant, ...sample });
      await mkdir(dirname(reportPath), { recursive: true });
      await writeFile(reportPath, JSON.stringify(report, null, 2) + '\n');
      if (code !== 0 || !sample.success) throw new Error(`Sample failed: ${output}`);
      console.log(`${variant}: ${sample.cycles[0].loading.totalMs} ms`);
    }
  }
  report.summary = {};
  for (const variant of ['before', 'after']) {
    const samples = report.samples.filter(sample => sample.variant === variant).map(sample => sample.cycles[0].loading);
    report.summary[variant] = { totalMedianMs: median(samples.map(sample => sample.totalMs)),
      minMs: Math.min(...samples.map(sample => sample.totalMs)), maxMs: Math.max(...samples.map(sample => sample.totalMs)),
      framesOver50Ms: median(samples.map(sample => sample.framesOver50Ms)),
      steps: Object.fromEntries(['landing-planned', 'player-spawn-ready', 'shaders-complete', 'landing-cpu-ready', 'landing-shaders-compiled', 'landing-gpu-ready', 'flight-start', 'flight-end']
        .map(name => [name, median(samples.map(sample => sample.steps.find(step => step.name === name)?.atMs).filter(value => value !== undefined))])) };
  }
  report.summary.diffMs = report.summary.after.totalMedianMs - report.summary.before.totalMedianMs;
  report.summary.diffPercent = report.summary.diffMs / report.summary.before.totalMedianMs * 100;
  await writeFile(reportPath, JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report.summary, null, 2));
} finally {
  servers.forEach(server => server.kill());
}
