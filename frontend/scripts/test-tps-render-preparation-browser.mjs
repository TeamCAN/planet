import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:net';
import { gzipSync } from 'node:zlib';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
async function freePort() {
  const server = createServer();
  await new Promise((yes, no) => { server.once('error', no); server.listen(0, '127.0.0.1', yes); });
  const port = server.address().port; await new Promise(yes => server.close(yes)); return port;
}
const profile = await mkdtemp(join(tmpdir(), 'planet-rear-view-'));
const vitePort = await freePort(), debugPort = await freePort();
const origin = `http://127.0.0.1:${vitePort}`, debug = `http://127.0.0.1:${debugPort}`;
const vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(vitePort), '--strictPort'], { cwd: root, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
let viteOutput = ''; vite.stdout.on('data', data => { viteOutput += data; }); vite.stderr.on('data', data => { viteOutput += data; });
const chrome = spawn(process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', [
  '--headless=new', '--enable-unsafe-webgpu', '--no-first-run', '--no-default-browser-check', '--disable-background-timer-throttling',
  `--remote-debugging-port=${debugPort}`, `--user-data-dir=${profile}`, 'about:blank',
], { windowsHide: true, stdio: 'ignore' });
let socket;
async function waitFor(url) {
  for (let attempt = 0; attempt < 200; attempt++) {
    try { const response = await fetch(url); if (response.ok) return response; } catch { /* Wait for local startup. */ }
    await new Promise(yes => setTimeout(yes, 200));
  }
  throw new Error(`Timed out: ${url}\n${viteOutput}`);
}
try {
  await waitFor(`${origin}/scripts/runtime-cpu.html`); await waitFor(`${debug}/json/version`);
  const target = await (await fetch(`${debug}/json/new?${origin}/scripts/runtime-cpu.html`, { method: 'PUT' })).json();
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((yes, no) => { socket.onopen = yes; socket.onerror = no; });
  let id = 0; const pending = new Map(); const browserErrors = [];
  socket.onmessage = event => {
    const message = JSON.parse(event.data);
    if (message.method === 'Runtime.exceptionThrown') browserErrors.push(message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text);
    if (message.id) {
      const request = pending.get(message.id); if (!request) return;
      pending.delete(message.id); clearTimeout(request.timer);
      if (message.error) request.no(new Error(JSON.stringify(message.error))); else request.yes(message.result);
    }
  };
  const send = (method, params) => new Promise((yes, no) => {
    const requestId = ++id;
    const timer = setTimeout(() => { pending.delete(requestId); no(new Error(`CDP timeout: ${method}`)); }, 120000);
    pending.set(requestId, { yes, no, timer }); socket.send(JSON.stringify({ id: requestId, method, params }));
  });
  const evaluate = async expression => {
    const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, timeout: 90000 });
    if (result.exceptionDetails) throw new Error((result.exceptionDetails.exception?.description ?? JSON.stringify(result.exceptionDetails)) + '\n' + browserErrors.join('\n'));
    return result.result.value;
  };
  await send('Runtime.enable');
  await send('Page.bringToFront');
  for (let attempt = 0; attempt < 100; attempt++) {
    if (await evaluate("location.pathname === '/scripts/runtime-cpu.html' && document.readyState === 'complete'")) break;
    await new Promise(yes => setTimeout(yes, 100));
  }
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await evaluate(`(async () => {
    const runtime = (await import('/@react-refresh')).default;
    runtime.injectIntoGlobalHook(window); window.$RefreshReg$ = () => {}; window.$RefreshSig$ = () => type => type;
    window.__vite_plugin_react_preamble_installed__ = true;
  })()`);
  const results = [];
  const rearView = process.argv.includes('--rear-view');
  const culling = process.argv.includes('--rear-culling');
  const timing = process.argv.includes('--dissolve-timing');
  const snowRespawn = process.argv.includes('--snow-respawn');
  const respawnCollision = snowRespawn || process.argv.includes('--respawn-collision');
  const exportRocks = process.argv.includes('--export-ember-rocks');
  const rockVisual = process.argv.includes('--rock-visual');
  for (const forceWebGL of exportRocks ? [true] : [true, false]) {
    results.push(await evaluate(rockVisual
      ? `import('/src/scripts/_test-player-rock-visual-browser.tsx').then(m => m.testPlayerRockVisual(${forceWebGL}))`
      : exportRocks
      ? `import('/src/scripts/_export-ember-rocks-browser.tsx').then(m => m.exportEmberRocks())`
      : respawnCollision
      ? `import('/src/scripts/_test-retained-player-collision-browser.tsx').then(m => m.testRetainedPlayerCollision(${forceWebGL},${snowRespawn}))`
      : timing
      ? `import('/src/scripts/_test-dissolve-timing-browser.tsx').then(m => m.testDissolveTiming(${forceWebGL}))`
      : culling
      ? `import('/src/scripts/_test-rear-view-browser.ts').then(m => m.testRearViewBrowser(${forceWebGL}))`
      : rearView
      ? `import('/src/scripts/_measure-rear-view-browser.ts').then(m => m.measureRearViewBrowser(${forceWebGL}))`
      : `import('/src/scripts/_test-tps-render-preparation-browser.ts').then(m => m.testTpsRenderPreparation(${forceWebGL}))`));
  }
  if (browserErrors.length) throw new Error(browserErrors.join('\n'));
  const report = { capturedAt: new Date().toISOString(), mode: 'Vite development fixture', results };
  const reportPath = resolve(root, rockVisual ? '../docs/performance/player-rock-visual.json' : exportRocks ? '../backend/src/main/resources/ember-combat-rocks.json.gz' : snowRespawn ? '../docs/performance/snow-retained-player-collision.json' : respawnCollision ? '../docs/performance/retained-player-collision.json' : timing ? '../docs/performance/tps-dissolve-timing.json' : culling ? '../docs/performance/tps-rear-culling.json' : rearView
    ? `../docs/performance/tps-rear-view-${process.argv.includes('--baseline') ? 'before' : 'after'}.json`
    : '../docs/performance/tps-render-preparation.json');
  await mkdir(dirname(reportPath), { recursive: true });
  await writeFile(reportPath, exportRocks ? gzipSync(JSON.stringify(results[0])) : JSON.stringify(report, null, 2) + '\n');
  console.log(exportRocks ? `Exported ${results[0].length} Ember rock hulls to ${reportPath}` : JSON.stringify(report, null, 2));
  await send('Browser.close').catch(() => undefined);
} finally { socket?.close(); chrome.kill(); vite.kill(); }
