import { spawn } from 'node:child_process';
import { mkdtemp } from 'node:fs/promises';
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
const profile = await mkdtemp(join(tmpdir(), 'planet-cloud-webgpu-'));
const chromePath = process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const vitePort = await freePort();
const debugPort = await freePort();
const origin = `http://127.0.0.1:${vitePort}`;
const debugOrigin = `http://127.0.0.1:${debugPort}`;
const vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--configLoader', 'runner', '--host', '127.0.0.1', '--port', String(vitePort), '--strictPort'], { cwd: root, windowsHide: true, stdio: 'pipe' });
const chrome = spawn(chromePath, ['--headless=new', '--no-first-run', '--no-default-browser-check', `--remote-debugging-port=${debugPort}`, `--user-data-dir=${profile}`, '--enable-unsafe-webgpu', 'about:blank'], { windowsHide: true, stdio: 'pipe' });
let socket;
console.log('Starting Vite and Chrome', vite.pid, chrome.pid, origin, debugOrigin);
vite.stderr.on('data', data => process.stderr.write(data));
chrome.stderr.on('data', data => process.stderr.write(data));
const deadline = setTimeout(() => { socket?.close(); chrome.kill(); vite.kill(); process.exitCode = 1; }, 45000);
async function waitFor(url) {
  for (let attempt = 0; attempt < 100; attempt++) {
    try { const response = await fetch(url, { signal: AbortSignal.timeout(1000) }); if (response.ok) return response; } catch { /* Starting. */ }
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  throw new Error(`Timed out: ${url}`);
}
try {
  await waitFor(`${origin}/scripts/cloud-mask.html`);
  await waitFor(`${debugOrigin}/json/version`);
  const target = await (await fetch(`${debugOrigin}/json/new?${origin}/scripts/cloud-mask.html`, { method: 'PUT' })).json();
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  let id = 0;
  const pending = new Map();
  socket.onmessage = event => {
    const message = JSON.parse(event.data);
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
  for (let attempt = 0; attempt < 100; attempt++) {
    const ready = await send('Runtime.evaluate', { expression: "location.pathname === '/scripts/cloud-mask.html' && document.readyState === 'complete'", returnByValue: true });
    if (ready.result.value) break;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  const result = await send('Runtime.evaluate', {
    expression: "import('/src/scripts/_test-preparation-output-browser.ts').then(module => module.testPreparationOutput())",
    awaitPromise: true, returnByValue: true, timeout: 120000,
  });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? JSON.stringify(result.exceptionDetails));
  console.log(result.result.value);
  await send('Browser.close').catch(() => undefined);
} finally {
  clearTimeout(deadline);
  socket?.close();
  chrome.kill();
  vite.kill();
}
