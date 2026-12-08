import { spawn } from 'node:child_process';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:net';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
async function freePort() {
  const server = createServer();
  await new Promise((yes, no) => { server.once('error', no); server.listen(0, '127.0.0.1', yes); });
  const port = server.address().port; await new Promise(yes => server.close(yes)); return port;
}
const profile = await mkdtemp(join(tmpdir(), 'planet-audio-'));
const vitePort = await freePort(), debugPort = await freePort();
const origin = `http://127.0.0.1:${vitePort}`, debug = `http://127.0.0.1:${debugPort}`;
const vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(vitePort), '--strictPort'], { cwd: root, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
let viteOutput = ''; vite.stdout.on('data', data => { viteOutput += data; }); vite.stderr.on('data', data => { viteOutput += data; });
const chrome = spawn(process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', [
  '--headless=new', '--autoplay-policy=no-user-gesture-required', '--enable-unsafe-webgpu', '--no-first-run', '--no-default-browser-check', '--disable-background-timer-throttling',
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
    if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'info') console.log(...message.params.args.map(arg => arg.value ?? arg.description));
    if (message.id) {
      const request = pending.get(message.id); if (!request) return;
      pending.delete(message.id); clearTimeout(request.timer);
      if (message.error) request.no(new Error(JSON.stringify(message.error))); else request.yes(message.result);
    }
  };
  const send = (method, params) => new Promise((yes, no) => {
    const requestId = ++id;
    const timer = setTimeout(() => { pending.delete(requestId); no(new Error(`CDP timeout: ${method}`)); }, 240000);
    pending.set(requestId, { yes, no, timer }); socket.send(JSON.stringify({ id: requestId, method, params }));
  });
  const evaluate = async expression => {
    const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, timeout: 180000 });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? JSON.stringify(result.exceptionDetails));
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
  const resident = process.argv.includes('--resident');
  const shadowCadence = process.argv.includes('--shadow-cadence');
  const enemyVisual = process.argv.includes('--enemy-visual');
  const enemyModelAb = process.argv.includes('--enemy-model-ab');
  const movingShadow = process.argv.includes('--moving-shadow');
  const snowballShadow = process.argv.includes('--snowball-shadow');
  const results = await evaluate(snowballShadow
    ? "import('/src/scripts/_test-moving-snowball-shadow.tsx').then(m => m.testMovingSnowballShadow())"
    : movingShadow
    ? "import('/src/scripts/_test-moving-player-shadow.tsx').then(m => m.testMovingPlayerShadow())"
    : enemyModelAb
    ? "import('/src/scripts/_audit-enemy-model-ab.tsx').then(m => m.auditEnemyModelAb())"
    : enemyVisual
    ? "import('/src/scripts/_test-enemy-visual-browser.tsx').then(m => m.testEnemyVisual())"
    : shadowCadence
    ? "import('/src/scripts/_test-shadow-cadence-browser.tsx').then(m => m.testShadowCadence())"
    : resident
    ? "import('/src/scripts/_audit-hidden-planet-work.tsx').then(m => m.auditHiddenPlanetWork())"
    : "import('/src/scripts/_audit-tps-followup.tsx').then(m => m.auditTpsFollowup())");
  if (browserErrors.length) throw new Error(browserErrors.join('\n'));
  if (results.images) {
    for (const [name, url] of Object.entries(results.images)) await writeFile(resolve(root, `../docs/performance/${snowballShadow ? 'snowball-shadow' : movingShadow ? 'moving-shadow' : 'enemy-visual'}-${name}.png`), Buffer.from(url.split(',')[1], 'base64'));
    delete results.images;
  }
  await writeFile(resolve(root, '../docs/performance/' + (snowballShadow ? 'snowball-shadow-verification' : movingShadow ? 'moving-player-shadow-verification' : enemyModelAb ? 'enemy-model-ab' : enemyVisual ? 'enemy-visual-verification' : shadowCadence ? 'shadow-cadence-verification' : resident ? 'hidden-planet-work-audit' : 'tps-followup-audit' + (process.argv.includes('--after') ? '-after' : '')) + '.json'), JSON.stringify(results, null, 2)); console.log('Saved TPS map and multiplayer audit report.');
  if (enemyVisual && !results.appearanceMatched) throw new Error('Enemy appearance comparison failed; images and metrics saved.');
  if (movingShadow && (!results.reproduced || !results.fixed)) throw new Error('Moving self-shadow regression check failed; images and metrics saved.');
  if (snowballShadow && (!results.reproduced || !results.fixed)) throw new Error('Snowball self-shadow regression check failed; images and metrics saved.');
  await send('Browser.close').catch(() => undefined);
} finally { socket?.close(); chrome.kill(); vite.kill(); }

