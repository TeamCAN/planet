import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:net';
import assert from 'node:assert/strict';

// Start the Vite development server first. Authentication/networking are bypassed
// explicitly to isolate resident-Canvas rendering, not to validate online sessions.
const origin = process.env.AUDIT_ORIGIN ?? 'http://127.0.0.1:3000';
const backend = process.argv.includes('--webgl') ? 'webgl' : 'webgpu';
const planet = process.argv.includes('--snow') ? 0 : 1;
const scene = planet === 0 ? 'PLANET' : 'EMBER_PLANET';
const bridge = '/src/scripts/_test-tps-gameplay-bridge.ts';
const artifact = `planet-reentry-${planet === 0 ? 'snow' : 'ember'}-${backend}${process.argv.includes('--baseline') ? '-baseline' : ''}${process.argv.includes('--measure') ? '-render-ab' : ''}${process.argv.includes('--monsters') ? '-monsters' : ''}${process.argv.includes('--p95') ? '-p95' : ''}`;
const monsterAudit = process.argv.includes('--monsters');
const loadingOnly = process.argv.includes('--loading-only');
const cycleIndex = process.argv.indexOf('--cycles');
const cycles = cycleIndex < 0 ? (loadingOnly ? 1 : 3) : Number(process.argv[cycleIndex + 1]);
if (!Number.isInteger(cycles) || cycles < 1 || cycles > 3) throw new Error('--cycles must be 1..3');
if (loadingOnly && cycles !== 1) throw new Error('--loading-only requires one fresh entry');
const output = resolve(dirname(fileURLToPath(import.meta.url)), '../../backend/build');
const profile = await mkdtemp(join(tmpdir(), 'planet-reentry-'));
const listener = createServer();
await new Promise(resolve => listener.listen(0, '127.0.0.1', resolve));
const port = listener.address().port;
await new Promise(resolve => listener.close(resolve));
const chrome = spawn(process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', [
  '--headless=new', '--enable-unsafe-webgpu', '--no-first-run', '--no-default-browser-check',
  '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
  `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, 'about:blank',
], { windowsHide: true, stdio: 'ignore' });
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const report = { capturedAt: new Date().toISOString(), mode: 'offline rendering isolation', backend, scene, cycles: [], exceptions: [], consoleErrors: [] };
let socket, send, evaluate;
try {
  await mkdir(output, { recursive: true });
  let target;
  for (let i = 0; i < 100; i++) {
    try {
      target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
      break;
    } catch { await sleep(200); }
  }
  assert(target, 'Headless Chrome did not start');
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  let id = 0;
  const pending = new Map();
  socket.onmessage = event => {
    const message = JSON.parse(event.data);
    if (message.method === 'Runtime.exceptionThrown') report.exceptions.push(message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text);
    if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') report.consoleErrors.push(message.params.args.map(arg => arg.description ?? arg.value).join(' '));
    if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'info') console.log(...message.params.args.map(arg => arg.value ?? arg.description));
    const task = pending.get(message.id);
    if (!task) return;
    pending.delete(message.id); clearTimeout(task.timer);
    message.error ? task.reject(new Error(JSON.stringify(message.error))) : task.resolve(message.result);
  };
  send = (method, params = {}) => new Promise((resolve, reject) => {
    const key = ++id;
    const timer = setTimeout(() => { pending.delete(key); reject(new Error(`CDP timeout: ${method}`)); }, 180000);
    pending.set(key, { resolve, reject, timer });
    socket.send(JSON.stringify({ id: key, method, params }));
  });
  evaluate = async expression => {
    const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
    return result.result.value;
  };
  const snapshot = `import('${bridge}').then(m => m.snapshot())`;
  const wait = async (expression, label) => {
    const started = Date.now();
    while (Date.now() - started < 180000) {
      if (await evaluate(expression)) return;
      await sleep(500);
    }
    throw new Error(`Timed out: ${label}`);
  };
  const click = async selector => {
    const literal = JSON.stringify(selector);
    await wait(`(() => { const b = document.querySelector(${literal}); return b && !b.disabled && !b.closest('[inert]'); })()`, selector);
    await evaluate(`document.querySelector(${literal}).click()`);
  };
  await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', process.argv.includes('--p95')
    ? { width: 1434, height: 778, deviceScaleFactor: 1.25, mobile: false }
    : { width: 960, height: 640, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: `${origin}/?renderer=${backend}` });
  await wait("document.querySelector('#root')?.childElementCount > 0", 'application startup');
  // The initial auth callback routes to ENTRY. Let it finish before the test
  // overrides the scene, so slow cold starts cannot reset PLANET_SELECT.
  await wait("import('/src/features/accounts/auth/stores/useAuthStore.ts').then(m => !m.useAuthStore.getState().isLoading)", 'initial authentication');
  await evaluate("import('/src/scenes/stores/useSceneStore.ts').then(m => m.useSceneStore.getState().setCurrentScene('PLANET_SELECT'))");
  await wait(`${snapshot}.then(s => s.preview)`, 'selection preview');
  if (planet === 1) await click('[aria-label="Next planet"]');
  await wait(`${snapshot}.then(s => s.selected === ${planet} && s.pendingPreview === null)`, 'planet preview');
  await evaluate("import('/src/features/network/stores/useNetworkStore.ts').then(m => m.useNetworkStore.setState({ connectionCheckComplete: true, connectionState: 'disconnected' }))");
  for (let cycle = 0; cycle < cycles; cycle++) {
    let preview;
    if (loadingOnly) await sleep(1000);
    if (planet === 1 && !loadingOnly) await evaluate(`import('${bridge}').then(m => { window.stopEmberPreviewAudit = m.startEmberPreviewAudit(); })`);
    await click('.ps .ui-btn--primary');
    await wait(`${snapshot}.then(s => s.scene === '${scene}' && s.revealed && !s.frozen && s.spawn === 'ready')`, 'playable planet');
    if (planet === 1 && !loadingOnly) {
      preview = await evaluate('window.stopEmberPreviewAudit()');
      assert(preview.loadingFrames > 0, 'Observe preview frames while landing resources load');
      assert.deepEqual(preview.failures, [], 'Preview meshes must stay resident and visible during loading');
      console.log(`Ember preview: ${preview.chunks} chunks retained across ${preview.loadingFrames} loading frames`);
    }
    if (loadingOnly) {
      await wait("window.planetLoadingMetrics?.runs().some(run => run.segment === 'landing')", 'landing metrics');
      const loading = await evaluate("window.planetLoadingMetrics.runs().findLast(run => run.segment === 'landing')");
      report.environment = await evaluate(`import('${bridge}').then(m => {
        const info = m.getGameplayRenderState().gl.backend.device?.adapterInfo;
        return { userAgent: navigator.userAgent, hardwareConcurrency: navigator.hardwareConcurrency,
          gpu: info ? { vendor: info.vendor, architecture: info.architecture, device: info.device, description: info.description } : null };
      })`);
      assert.equal(loading.hidden, false, 'Measurement tab must remain visible');
      report.cycles.push({ cycle, loading, state: await evaluate(snapshot) });
      console.log(`Ember loading: ${loading.totalMs}ms`);
      continue;
    }
    await sleep(3500);
    const state = await evaluate(snapshot);
    assert.equal(state.controllers, 1);
    assert.equal(state.renderer, backend === 'webgpu' ? 'webgpu' : 'webgl2');
    const validationError = await evaluate(`import('${bridge}').then(async m => {
      const gl = m.getGameplayRenderState().gl, device = gl.backend.device;
      device?.pushErrorScope('validation');
      await new Promise(resolve => setTimeout(resolve, 250));
      return (await device?.popErrorScope())?.message ?? null;
    })`);
    assert.equal(validationError, null, 'GPU frame validation');
    const screenshot = await send('Page.captureScreenshot', { format: 'png' });
    const filename = `${artifact}-${cycle}.png`;
    await writeFile(join(output, filename), Buffer.from(screenshot.data, 'base64'));
    // Decode the actual composited screenshot. A WebGPU canvas read outside its
    // render callback may already be cleared and is not a reliable pixel oracle.
    const colors = await evaluate(`(async () => {
      const image = new Image(); image.src = 'data:image/png;base64,${screenshot.data}'; await image.decode();
      const canvas = document.createElement('canvas'); canvas.width = 64; canvas.height = 64;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(image, image.width * .15, image.height * .35, image.width * .7, image.height * .4, 0, 0, 64, 64);
      const pixels = ctx.getImageData(0, 0, 64, 64).data, colors = new Set();
      for (let i = 0; i < pixels.length; i += 4) colors.add([pixels[i] >> 3, pixels[i + 1] >> 3, pixels[i + 2] >> 3].join(','));
      return colors.size;
    })()`);
    assert(colors >= 12, `World viewport is flat: ${colors} quantized colors`);
    report.cycles.push({ cycle, state, validationError, viewportColors: colors, screenshot: filename, preview });
    console.log(`${scene} ${backend} entry ${cycle + 1}/${cycles}: ${colors} world colors, one controller, no GPU validation error`);
    if (process.argv.includes('--measure')) {
      report.renderAb = await evaluate("import('/src/scripts/_measure-tps-render-ab.ts').then(m => m.measureTpsRenderAb())");
    }
    if (monsterAudit) {
      await send('Profiler.enable'); await send('Profiler.setSamplingInterval', { interval: 1000 }); await send('Profiler.start');
      report.monsters = await evaluate("import('/src/scripts/_measure-tps-monsters.ts').then(m => m.measureTpsMonsters())");
      const { profile: cpuProfile } = await send('Profiler.stop');
      await writeFile(join(output, `${artifact}-monsters.cpuprofile`), JSON.stringify(cpuProfile));
      const nodes = new Map(cpuProfile.nodes.map(node => [node.id, node]));
      const self = new Map();
      cpuProfile.samples.forEach((nodeId, index) => self.set(nodeId, (self.get(nodeId) ?? 0) + cpuProfile.timeDeltas[index] / 1000));
      report.monsterCpuSamples = [...self].sort((a, b) => b[1] - a[1]).slice(0, 40).map(([id, selfMs]) => ({ selfMs, frame: nodes.get(id).callFrame }));
    }
    if (process.argv.includes('--p95')) report.p95Ab = await evaluate("import('/src/scripts/_measure-tps-p95.ts').then(m => m.measureTpsP95())");
    if (cycle < cycles - 1) {
      await evaluate(`import('${bridge}').then(m => m.die())`);
      await click('.player-death-overlay__leave');
      await wait(`${snapshot}.then(s => s.scene === 'PLANET_SELECT' && s.returnPhase === 'idle')`, 'planet return');
    }
  }
  assert.deepEqual(report.exceptions, []);
  const knownStartupShadowError = error => /^THREE\.Destroyed texture \[Texture "Shadow(?:Map|DepthTexture)"\] used in a submit\./.test(error);
  assert.deepEqual(loadingOnly ? report.consoleErrors.filter(error => !knownStartupShadowError(error)) : report.consoleErrors, []);
  report.success = true;
} catch (error) {
  report.success = false; report.failure = String(error); process.exitCode = 1; console.error(error);
  if (send) {
    try {
      const capture = await send('Page.captureScreenshot', { format: 'png' });
      await writeFile(join(output, `${artifact}-failure.png`), Buffer.from(capture.data, 'base64'));
    } catch { /* Preserve the original failure. */ }
  }
} finally {
  await writeFile(join(output, `${artifact}.json`), JSON.stringify(report, null, 2) + '\n');
  try { await send?.('Browser.close'); } catch { /* Browser may have exited. */ }
  socket?.close(); chrome.kill();
}
