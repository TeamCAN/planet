import { spawn } from 'node:child_process';
import { mkdtemp } from 'node:fs/promises';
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
const profile = await mkdtemp(join(tmpdir(), 'planet-pointer-lock-'));
const vitePort = await freePort(), debugPort = await freePort();
const origin = `http://127.0.0.1:${vitePort}`, debug = `http://127.0.0.1:${debugPort}`;
const vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(vitePort), '--strictPort'], { cwd: root, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
let viteOutput = ''; vite.stdout.on('data', data => { viteOutput += data; }); vite.stderr.on('data', data => { viteOutput += data; });
const chrome = spawn(process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', [
  '--headless=new', '--autoplay-policy=no-user-gesture-required', '--window-size=960,640', '--no-first-run', '--no-default-browser-check', '--disable-background-timer-throttling',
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
  await evaluate(`(async () => {
    const { registerCameraCanvas } = await import('/src/features/camera/activeCameraCanvas.ts');
    const { bindCameraPointerLock } = await import('/src/features/camera/bindCameraPointerLock.ts');
    const { useLoadingStore } = await import('/src/features/ui/stores/useLoadingStore.ts');
    const { useSceneStore } = await import('/src/scenes/stores/useSceneStore.ts');
    const { usePlayerDeathStore } = await import('/src/features/player/death/stores/usePlayerDeathStore.ts');
    useSceneStore.setState({ currentScene: 'EMBER_PLANET' });
    useLoadingStore.setState({ isTransitionComplete: true, playerSpawnStatus: 'ready' });
    usePlayerDeathStore.setState({ status: 'alive' });
    const canvas = document.createElement('canvas'); canvas.id = 'lock-test';
    canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%';
    document.body.append(canvas); registerCameraCanvas(canvas); bindCameraPointerLock(canvas);
  })()`);
  // Use a real browser mouse press, with no release/click event before the assertion.
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 300, y: 200, button: 'left', clickCount: 1 });
  let locked = false;
  for (let i = 0; i < 100; i++) {
    locked = await evaluate("document.pointerLockElement?.id === 'lock-test'");
    if (locked) break;
    await new Promise(resolve => setTimeout(resolve, 30));
  }
  if (!locked) throw new Error('Native mouse press did not acquire pointer lock in windowed browser');
  for (const [x, y] of [[-200, -200], [2400, 1800], [100, 100]]) {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'left', buttons: 1 });
    if (!await evaluate("document.pointerLockElement?.id === 'lock-test'")) throw new Error('Pointer lock escaped on boundary movement');
  }
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 300, y: 200, button: 'left', clickCount: 1 });
  await evaluate('document.exitPointerLock()');
  await new Promise(resolve => setTimeout(resolve, 100));
  if (await evaluate('!!document.pointerLockElement')) throw new Error('Explicit exit did not release pointer lock');
  if (browserErrors.length) throw new Error(browserErrors.join('\n'));
  console.log('Windowed Chromium: native press locks before mouseup; boundary movements retain lock; explicit exit releases it.');
  await send('Browser.close').catch(() => undefined);
} finally { socket?.close(); chrome.kill(); vite.kill(); }

