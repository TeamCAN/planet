import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:net';
import assert from 'node:assert/strict';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
async function freePort() {
  const server = createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return port;
}
const vitePort = await freePort(), debugPort = await freePort();
const profile = await mkdtemp(join(tmpdir(), 'planet-vfx-lifecycle-'));
const origin = `http://127.0.0.1:${vitePort}`;
const vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(vitePort), '--strictPort'], { cwd: root, windowsHide: true, stdio: 'ignore' });
const chrome = spawn(process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', [
  '--headless=new', '--enable-unsafe-webgpu', '--no-first-run',
  `--remote-debugging-port=${debugPort}`, `--user-data-dir=${profile}`, 'about:blank',
], { windowsHide: true, stdio: 'ignore' });
let socket;
const report = { capturedAt: new Date().toISOString(), results: [] };
async function ready(url) {
  for (let i = 0; i < 150; i++) {
    try { const response = await fetch(url); if (response.ok) return response; } catch { /* Local startup. */ }
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  throw new Error(`Startup timed out: ${url}`);
}
try {
  await ready(`${origin}/scripts/runtime-cpu.html`);
  await ready(`http://127.0.0.1:${debugPort}/json/version`);
  const target = await (await fetch(`http://127.0.0.1:${debugPort}/json/new?${origin}/scripts/runtime-cpu.html`, { method: 'PUT' })).json();
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  let id = 0;
  const pending = new Map();
  socket.onmessage = event => {
    const message = JSON.parse(event.data), task = pending.get(message.id);
    if (!task) return;
    pending.delete(message.id); clearTimeout(task.timer);
    message.error ? task.reject(new Error(JSON.stringify(message.error))) : task.resolve(message.result);
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const key = ++id;
    const timer = setTimeout(() => { pending.delete(key); reject(new Error(`CDP timeout: ${method}`)); }, 90000);
    pending.set(key, { resolve, reject, timer });
    socket.send(JSON.stringify({ id: key, method, params }));
  });
  await send('Runtime.enable');
  for (let i = 0; i < 100; i++) {
    const loaded = await send('Runtime.evaluate', { expression: "location.pathname === '/scripts/runtime-cpu.html' && document.readyState === 'complete'", returnByValue: true });
    if (loaded.result.value) break;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  for (const forceWebGL of [false, true]) {
    const result = await send('Runtime.evaluate', {
      expression: `import('/src/scripts/_test-vfx-sprite-lifecycle-browser.ts').then(m => m.testVfxSpriteLifecycle(${forceWebGL}))`,
      awaitPromise: true, returnByValue: true,
    });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
    const value = result.result.value;
    assert.equal(value.backend, forceWebGL ? 'webgl2' : 'webgpu');
    report.results.push(value);
    console.log(`${value.backend}: ${value.cycles} particle teardown cycles retain sprite pixels without GPU validation errors`);
  }
  report.success = true;
} catch (error) {
  report.success = false; report.failure = String(error); process.exitCode = 1; console.error(error);
} finally {
  await mkdir(resolve(root, '../backend/build'), { recursive: true });
  await writeFile(resolve(root, '../backend/build/vfx-sprite-lifecycle.json'), JSON.stringify(report, null, 2) + '\n');
  socket?.close(); chrome.kill(); vite.kill();
}
