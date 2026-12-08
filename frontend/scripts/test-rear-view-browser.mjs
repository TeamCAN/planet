import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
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
  const report = { capturedAt: new Date().toISOString(), actualGameplay: false, mode: 'Local browser fixtures', rendering: [], canvas: [], integration: [], performance: [], settings: null, mobile: null };
  for (const forceWebGL of process.argv.includes('--settings-only') ? [] : [true, false]) {
    report.rendering.push(await evaluate(`import('/src/scripts/_test-rear-view-browser.ts').then(m => m.testRearViewBrowser(${forceWebGL}))`));
    report.canvas.push(await evaluate(`import('/src/scripts/_test-rear-view-canvas-browser.ts').then(m => m.testRearViewCanvasBrowser(${forceWebGL}))`));
    report.integration.push(await evaluate(`import('/src/scripts/_test-rear-view-integration-browser.ts').then(m => m.testRearViewIntegrationBrowser(${forceWebGL}))`));
    report.atmosphere ??= [];
    report.atmosphere.push(await evaluate(`import('/src/scripts/_test-atmosphere-lifecycle-browser.ts').then(m => m.testAtmosphereLifecycleBrowser(${forceWebGL}))`));
    report.performance.push(await evaluate(`import('/src/scripts/_measure-rear-view-browser.ts').then(m => m.measureRearViewBrowser(${forceWebGL}))`));
    if (!forceWebGL && [report.rendering.at(-1), report.canvas.at(-1), report.integration.at(-1), report.performance.at(-1)].some(value => value.backend !== 'webgpu'))
      throw new Error('WebGPU validation requires an actual WebGPU backend; WebGL fallback is not sufficient.');
    console.log(`Rear view rendering, integration and measurement completed: ${forceWebGL ? 'WebGL' : 'WebGPU'}`);
  }
  if (process.argv.includes('--rendering-only')) {
    if (browserErrors.length) throw new Error(browserErrors.join('\n'));
    const reportPath = resolve(root, '../docs/performance/tps-first-use-preparation.json');
    await writeFile(reportPath, JSON.stringify(report, null, 2) + '\n');
    console.log(JSON.stringify(report.rendering, null, 2));
    console.log(`Report: ${reportPath}`);
    await send('Browser.close').catch(() => undefined);
    process.exitCode = 0;
  } else {
  report.settings = await evaluate("import('/src/scripts/_test-rear-view-settings-browser.ts').then(m => m.testRearViewSettingsBrowser())");
  const artifacts = resolve(root, '../backend/build'); await mkdir(artifacts, { recursive: true });
  const captureEditor = async (label, touch) => {
    const start = await evaluate("import('/src/scripts/_test-rear-view-settings-browser.ts').then(m => m.openRearViewEditorPreview())");
    const end = await evaluate('({x: innerWidth * .5, y: innerHeight * .4})');
    if (touch) {
      await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...start, id: 1 }] });
      await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...end, id: 1 }] });
      await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } else {
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...start, button: 'left', buttons: 1, clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...end, buttons: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...end, button: 'left', clickCount: 1 });
    }
    await evaluate("import('/src/scripts/_test-rear-view-settings-browser.ts').then(m => m.verifyRearViewEditorPreview())");
    report.settings.passed.push(touch ? 'native touch drag' : 'native mouse drag');
    const screenshot = await send('Page.captureScreenshot', { format: 'png' });
    await writeFile(join(artifacts, `rear-view-editor-${label}.png`), Buffer.from(screenshot.data, 'base64'));
    await evaluate("import('/src/scripts/_test-rear-view-settings-browser.ts').then(m => m.closeRearViewEditorPreview())");
  };
  const desktop = await send('Page.captureScreenshot', { format: 'png' });
  await writeFile(join(artifacts, 'rear-view-settings-desktop.png'), Buffer.from(desktop.data, 'base64'));
  await captureEditor('desktop', false);
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: false });
  report.mobile = await evaluate("import('/src/scripts/_test-rear-view-settings-browser.ts').then(m => m.verifyRearViewSettingsViewport())");
  const mobile = await send('Page.captureScreenshot', { format: 'png' });
  await writeFile(join(artifacts, 'rear-view-settings-mobile.png'), Buffer.from(mobile.data, 'base64'));
  await captureEditor('mobile', true);
  await evaluate("import('/src/scripts/_test-rear-view-settings-browser.ts').then(m => m.cleanupRearViewSettingsBrowser())");
  if (browserErrors.length) throw new Error(browserErrors.join('\n'));
  const reportPath = resolve(root, '../docs/performance/rear-view-browser-verification.json');
  await mkdir(dirname(reportPath), { recursive: true });
  if (report.rendering.length) await writeFile(reportPath, JSON.stringify(report, null, 2) + '\n');
  if (report.rendering.length) { console.log(JSON.stringify(report.performance, null, 2)); console.log(`Report: ${reportPath}`); }
  else console.log('Rear view settings, native mouse and touch dragging passed.');
  await send('Browser.close').catch(() => undefined);
  }
} finally { socket?.close(); chrome.kill(); vite.kill(); }
