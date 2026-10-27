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
  const target = await (await fetch(`${debug}/json/new?${origin}/scripts/runtime-cpu.html?renderer=${process.env.PREVIEW_RENDERER ?? 'webgpu'}`, { method: 'PUT' })).json();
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
  await evaluate("import('/src/scripts/_test-character-customization-browser.tsx').then(m => m.mountCustomizer())");
  async function waitUntil(expression) {
    for (let i = 0; i < 150; i++) {
      if (await evaluate(expression)) return;
      await new Promise(resolve => setTimeout(resolve, 200));
    }
    throw new Error('Timed out: ' + expression);
  }
  await waitUntil("!!document.querySelector('canvas')");
  await new Promise(resolve => setTimeout(resolve, 4000));
  const click = label => evaluate(`Array.from(document.querySelectorAll('button')).find(b => b.textContent === ${JSON.stringify(label)}).click()`);
  const step = label => evaluate(`document.querySelector('button[aria-label="' + ${JSON.stringify(label)} + '"]').click()`);
  const pose = () => evaluate("import('/src/scripts/_test-character-customization-browser.tsx').then(m => m.readPreviewPose())");
  const backend = (await pose()).backend;
  const expectedBackend = process.env.PREVIEW_RENDERER === 'webgl' ? 'webgl2' : 'webgpu';
  if (backend !== expectedBackend) throw new Error(`Expected ${expectedBackend}, got ${backend}`);
  console.log(`Preview renderer backend: ${backend}`);
  await click('웅크리기');
  await new Promise(resolve => setTimeout(resolve, 100));
  if (Math.abs((await pose()).scaleY - 0.45) > 0.001) throw new Error('Crouch pose did not apply');
  await click('점프');
  await new Promise(resolve => setTimeout(resolve, 300));
  if ((await pose()).y <= 1.1) throw new Error('Jump did not leave ground');
  await click('이동');
  const movement = [];
  for (let i = 0; i < 8; i++) { await new Promise(resolve => setTimeout(resolve, 100)); movement.push((await pose()).bodyScaleY); }
  if (Math.max(...movement) - Math.min(...movement) < 0.05) throw new Error('Movement animation did not advance');
  const output = resolve(root, '../docs/validation/character-customization');
  await mkdir(output, { recursive: true });
  await click('정지');
  const gallery = [];
  for (const [field, label, presets] of [
    ['hat', '모자', ['cap', 'crown', 'beanie', 'topHat', 'beret', 'wizard', 'party', 'headphones', 'halo', 'viking', 'none']],
    ['eyes', '눈 모양', ['round', 'sleepy', 'happy', 'angry', 'diamond', 'star', 'wink', 'heart', 'robot', 'classic']],
  ]) {
    for (const preset of presets) {
      await step(`다음 ${label}`);
      await new Promise(resolve => setTimeout(resolve, 250));
      if (!await evaluate(`JSON.parse(localStorage.getItem('planet.character-appearance')).state.appearance[${JSON.stringify(field)}] === ${JSON.stringify(preset)}`)) throw new Error('Preset cycle failed: ' + preset);
      if (preset !== 'none') {
        const clip = await evaluate("(() => { const r = document.querySelector('[role=img]').getBoundingClientRect(); return { x:r.x, y:r.y, width:r.width, height:r.height, scale:1 }; })()");
        const frame = await send('Page.captureScreenshot', { format: 'png', clip });
        gallery.push({ label: `${label}: ${preset}`, image: frame.data });
      }
    }
    await step(`이전 ${label}`);
    const last = presets[presets.length - 2];
    if (!await evaluate(`JSON.parse(localStorage.getItem('planet.character-appearance')).state.appearance[${JSON.stringify(field)}] === ${JSON.stringify(last)}`)) throw new Error('Reverse cycle failed');
    await step(`다음 ${label}`);
  }
  await evaluate(`(() => {
    const gallery = document.createElement('div'); gallery.id = 'preset-gallery';
    gallery.style.cssText = 'position:fixed;inset:0;z-index:9999;background:#edf2f2;padding:16px;display:grid;grid-template-columns:repeat(5,1fr);gap:8px;font:12px sans-serif';
    for (const item of ${JSON.stringify(gallery)}) {
      const card = document.createElement('div'); card.style.textAlign = 'center';
      const img = document.createElement('img'); img.src = 'data:image/png;base64,' + item.image; img.style.cssText = 'width:100%;height:160px;object-fit:contain';
      card.append(img, document.createElement('br'), item.label); gallery.append(card);
    }
    document.body.append(gallery);
  })()`);
  await new Promise(resolve => setTimeout(resolve, 200));
  const galleryShot = await send('Page.captureScreenshot', { format: 'png' });
  await writeFile(join(output, 'preset-gallery.png'), Buffer.from(galleryShot.data, 'base64'));
  await evaluate("document.getElementById('preset-gallery').remove()");
  for (const label of ['웅크리기', '이동', '점프', '정지']) {
    await click(label);
    await new Promise(resolve => setTimeout(resolve, 350));
    if (!await evaluate(`Array.from(document.querySelectorAll('button')).some(b => b.textContent === ${JSON.stringify(label)} && b.getAttribute('aria-pressed') === 'true')`)) throw new Error('Preset did not apply: ' + label);
  }
  await evaluate(`(() => {
    const input = document.querySelector('input[type=range]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, '120');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  await waitUntil("JSON.parse(localStorage.getItem('planet.character-appearance')).state.appearance.height === 1.2");
  await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 667, deviceScaleFactor: 1, mobile: true });
  if (await evaluate('document.documentElement.scrollWidth > innerWidth')) throw new Error('Mobile horizontal overflow');
  await step('다음 모자'); await step('다음 모자'); await step('다음 눈 모양');
  await new Promise(resolve => setTimeout(resolve, 1000));
  const screenshot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
  await writeFile(join(output, 'mobile-preview.png'), Buffer.from(screenshot.data, 'base64'));
  await evaluate("window.savedAppearance = localStorage.getItem('planet.character-appearance')");
  await evaluate("import('/src/features/player/stores/useCharacterAppearanceStore.ts').then(m => m.useCharacterAppearanceStore.setState({ appearance: { height: 1, hat: 'none', eyes: 'classic' } }))");
  await evaluate("localStorage.setItem('planet.character-appearance', window.savedAppearance)");
  await evaluate("import('/src/features/player/stores/useCharacterAppearanceStore.ts').then(m => m.useCharacterAppearanceStore.persist.rehydrate())");
  await waitUntil("document.querySelector('[role=img]').getAttribute('aria-label').includes('왕관')");
  await click('초기화');
  await waitUntil("JSON.parse(localStorage.getItem('planet.character-appearance')).state.appearance.hat === 'none'");
  if (await evaluate("document.body.textContent.includes('불러오지 못했습니다')")) throw new Error('Preview renderer failed');
  console.log('Customizer presets, motion controls, height, persistence, reset and mobile layout passed.');
  await evaluate("import('/src/scripts/_test-character-customization-browser.tsx').then(m => m.mountEntry())");
  await waitUntil("Array.from(document.querySelectorAll('button')).some(b => b.textContent.trim() === 'Enter as Guest')");
  await click('Enter as Guest');
  await waitUntil("!!document.querySelector('#entry-nickname') && !!document.querySelector('canvas')");
  await waitUntil("!document.querySelector('.es__hero') && !!document.querySelector('.character-preview-panel canvas')");
  if (await evaluate("!!document.querySelector('.es__card canvas') || !!document.querySelector('.es__card [aria-label=\"모션 미리보기\"]')")) throw new Error('Preview must be separate from settings card');
  if (await evaluate("document.querySelector('.character-customizer').textContent.includes('너비')")) throw new Error('Body helper copy must be removed');
  await new Promise(resolve => setTimeout(resolve, 1000));
  if ((await pose()).clearAlpha !== 0) throw new Error('Character canvas must be transparent');
  await step('다음 모자');
  if (!await evaluate("!!document.querySelector('#entry-nickname') && !document.querySelector('.es--entering')")) throw new Error('Preset submitted entry form');
  for (const [width, height] of [[375, 667], [667, 375], [1280, 900]]) {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 800 });
    await new Promise(resolve => setTimeout(resolve, 700));
    if (await evaluate('document.documentElement.scrollWidth > innerWidth')) throw new Error(`Entry overflow at ${width}x${height}`);
    const reachable = await evaluate(`(() => {
      const submit = document.querySelector('.es__nickname-form button[type=submit]');
      submit.scrollIntoView({ block: 'center' });
      const box = submit.getBoundingClientRect();
      return box.top >= 0 && box.bottom <= innerHeight;
    })()`);
    if (!reachable) throw new Error(`Nickname submit unreachable at ${width}x${height}`);
    if (width > 980 && !await evaluate(`(() => {
      const card = document.querySelector('.es__card').getBoundingClientRect();
      const preview = document.querySelector('.character-preview-panel').getBoundingClientRect();
      return preview.left > card.right && preview.right <= innerWidth && preview.bottom <= innerHeight;
    })()`)) throw new Error('Desktop preview must sit to the right of the card');
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    await writeFile(join(output, `entry-${width}x${height}.png`), Buffer.from(shot.data, 'base64'));
  }
  console.log('Actual guest nickname screen, non-submitting presets, portrait/landscape/desktop reachability passed.');
  await evaluate("import('/src/scripts/_test-character-customization-browser.tsx').then(m => m.mountEntry(true))");
  await waitUntil("!!document.querySelector('#entry-nickname') && !!document.querySelector('.es__avatar-wrap') && !!document.querySelector('canvas')");
  await evaluate("Promise.all(document.querySelector('.es').getAnimations({ subtree: true }).filter(animation => animation.effect.getComputedTiming().endTime !== Infinity).map(animation => animation.finished.catch(() => {})))");
  for (const [width, height] of [[320, 568], [375, 667], [412, 760], [667, 320], [844, 390], [1067, 412]]) {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: true });
    await evaluate("document.querySelector('.es__overlay').scrollTop = 0; document.activeElement?.blur()");
    await new Promise(resolve => setTimeout(resolve, 700));
    const layout = await evaluate(`(() => {
      const rect = selector => document.querySelector(selector).getBoundingClientRect();
      const card = rect('.es__card'), preview = rect('.character-preview-panel'), avatar = rect('.es__avatar-wrap');
      const controls = Array.from(document.querySelectorAll('.character-customizer__stepper button, .character-preview-panel button')).map(button => button.getBoundingClientRect());
      return {
        overflow: document.documentElement.scrollWidth > innerWidth,
        compactProfile: avatar.height <= 36,
        previewVisible: preview.top >= 0 && preview.bottom <= innerHeight,
        placement: innerWidth >= 600 ? preview.left >= card.right : preview.bottom <= card.top,
        touchTargets: controls.every(box => box.width >= 43 && box.height >= 44),
        touchBoxes: controls.map(box => [box.width, box.height]),
      };
    })()`);
    if (layout.overflow || !layout.compactProfile || !layout.previewVisible || !layout.placement || !layout.touchTargets) throw new Error(`Mobile returning guest layout ${width}x${height}: ${JSON.stringify(layout)}`);
    if (width === 375) {
      if ((await pose()).cameraZoom !== 1.5) throw new Error('Compact preview must enlarge the character');
      await click('점프'); await new Promise(resolve => setTimeout(resolve, 100));
      if ((await pose()).cameraZoom !== 0.85) throw new Error('Compact jump must use wider framing');
      await click('정지');
    }
    await step('다음 모자');
    if (!await evaluate("document.querySelector('[role=img]').getAttribute('aria-label').includes(document.querySelector('.character-customizer__selection strong').textContent)")) throw new Error('Mobile appearance preview did not update');
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    await writeFile(join(output, `mobile-returning-${width}x${height}.png`), Buffer.from(shot.data, 'base64'));
    const reachable = await evaluate(`(() => {
      const button = document.querySelector('.es__nickname-form button[type=submit]'); button.scrollIntoView({ block: 'center' });
      const box = button.getBoundingClientRect(); return box.top >= 0 && box.bottom <= innerHeight;
    })()`);
    if (!reachable) throw new Error(`Returning guest submit unreachable at ${width}x${height}`);
  }
  console.log('Returning guest mobile preview visibility, compact profile, portrait/landscape placement and 44px touch controls passed.');
  if (browserErrors.length) throw new Error(browserErrors.join('\n'));
  await send('Browser.close').catch(() => undefined);
} finally { socket?.close(); chrome.kill(); vite.kill(); }
