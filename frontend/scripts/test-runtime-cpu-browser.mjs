import { spawn } from 'node:child_process';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:net';

async function freePort() {
  const server = createServer();
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return port;
}

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const profile = await mkdtemp(join(tmpdir(), 'planet-runtime-cpu-'));
const chromePath = process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const vitePort = await freePort();
const debugPort = await freePort();
const origin = `http://127.0.0.1:${vitePort}`;
const debugOrigin = `http://127.0.0.1:${debugPort}`;
const vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(vitePort), '--strictPort'], { cwd: root, windowsHide: true, stdio: 'ignore' });
const chrome = spawn(chromePath, ['--headless=new', '--no-first-run', '--no-default-browser-check', `--remote-debugging-port=${debugPort}`, `--user-data-dir=${profile}`, '--enable-unsafe-webgpu', 'about:blank'], { windowsHide: true, stdio: 'ignore' });
let socket;
async function waitFor(url) {
  for (let attempt = 0; attempt < 100; attempt++) {
    try { const response = await fetch(url); if (response.ok) return response; } catch { /* 시작 대기 */ }
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  throw new Error(`Timed out: ${url}`);
}
try {
  await waitFor(`${origin}/scripts/runtime-cpu.html`);
  await waitFor(`${debugOrigin}/json/version`);
  const target = await (await fetch(`${debugOrigin}/json/new?${origin}/scripts/runtime-cpu.html`, { method: 'PUT' })).json();
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  let id = 0;
  const pending = new Map();
  socket.onmessage = event => {
    const message = JSON.parse(event.data);
    if (message.method === 'Runtime.exceptionThrown') console.error(message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text);
    if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') console.error(...message.params.args.map(value => value.description ?? value.value));
    if (message.id) {
      const request = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) request.reject(new Error(JSON.stringify(message.error)));
      else request.resolve(message.result);
    }
  };
  const send = (method, params) => new Promise((resolve, reject) => {
    const requestId = ++id;
    pending.set(requestId, { resolve, reject });
    socket.send(JSON.stringify({ id: requestId, method, params }));
  });
  await send('Runtime.enable');
  for (let attempt = 0; attempt < 100; attempt++) {
    const ready = await send('Runtime.evaluate', { expression: "location.pathname === '/scripts/runtime-cpu.html' && document.readyState === 'complete'", returnByValue: true });
    if (ready.result.value) break;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  const result = await send('Runtime.evaluate', {
    expression: "import('/src/scripts/_test-runtime-cpu-browser.ts').then(module => module.testRuntimeCpuBrowser())",
    awaitPromise: true, returnByValue: true, timeout: 120000,
  });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? JSON.stringify(result.exceptionDetails));
  const report = { capturedAt: new Date().toISOString(), ...result.result.value };
  await writeFile(resolve(root, '../docs/performance/runtime-cpu-browser-verification.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(report);
  await send('Browser.close').catch(() => undefined);
} finally {
  socket?.close();
  chrome.kill();
  vite.kill();
}
