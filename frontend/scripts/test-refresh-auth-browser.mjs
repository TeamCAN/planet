import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { createServer } from 'node:net';
import { randomUUID } from 'node:crypto';

const origin = process.env.PLANET_TEST_ORIGIN ?? 'http://localhost:3000';
const output = resolve(import.meta.dirname, '../../docs/validation/refresh-auth');
const profile = await mkdtemp(join(tmpdir(), 'planet-refresh-auth-'));
const portServer = createServer();
await new Promise(yes => portServer.listen(0, '127.0.0.1', yes));
const port = portServer.address().port;
await new Promise(yes => portServer.close(yes));
const chrome = spawn(process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', [
  '--headless=new', '--enable-unsafe-webgpu', '--no-first-run', '--no-default-browser-check',
  `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, 'about:blank',
], { windowsHide: true, stdio: 'ignore' });
const delay = ms => new Promise(yes => setTimeout(yes, ms));
const results = [];
const errors = [];
let socket, evaluate, send, testUid;
let accountCreated = false;
const email = `refresh-test-${randomUUID()}@example.com`;
const password = `Test-${randomUUID()}!`;

async function waitUntil(expression, timeout = 60000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try { if (await evaluate(expression)) return; } catch { /* Navigation replaces the execution context. */ }
    await delay(200);
  }
  throw new Error(`Timed out: ${expression}`);
}
const authState = "(await import('/src/features/accounts/auth/stores/useAuthStore.ts')).useAuthStore.getState()";
const sceneState = "(await import('/src/scenes/stores/useSceneStore.ts')).useSceneStore.getState()";
const firebaseAuth = "(await import('/src/db/firebase/config.ts')).auth";

async function reloadFrom(scene, expected, name) {
  await evaluate(`localStorage.setItem('scene-storage', JSON.stringify({state:{currentScene:${JSON.stringify(scene)},lastGameScene:'EMBER_PLANET'},version:0}))`);
  await send('Page.reload', { ignoreCache: true });
  await waitUntil("document.readyState === 'complete' && !!document.querySelector('#root')");
  await waitUntil(`(async()=> !${authState}.isLoading && ${sceneState}.currentScene === ${JSON.stringify(expected)})()`);
  const selector = expected === 'ENTRY' ? '.auth-form input[type=email]' : '.ps__title';
  await waitUntil(`!!document.querySelector(${JSON.stringify(selector)})`);
  const result = await evaluate(`(async()=>({scene:${sceneState}.currentScene,authenticated:${authState}.isAuthenticated,phase:(await import('/src/scenes/stores/useGamePhaseStore.ts')).useGamePhaseStore.getState().phase,nickname:(await import('/src/features/nameTag/stores/useNameTagStore.ts')).useNameTagStore.getState().localName,title:document.querySelector('.ps__title')?.textContent ?? document.querySelector('.auth-form__title')?.textContent}))()`);
  assert.equal(result.scene, expected);
  assert.equal(result.phase, expected === 'ENTRY' ? 'entry' : 'playing');
  results.push({ name, savedScene: scene, ...result });
  console.log(`PASS ${name}: ${scene} -> ${result.scene}`);
}

async function screenshot(name) {
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  await writeFile(join(output, name), Buffer.from(shot.data, 'base64'));
}

try {
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(`http://127.0.0.1:${port}/json/version`)).ok) break; } catch { /* Chrome startup. */ }
    await delay(100);
  }
  const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((yes, no) => { socket.onopen = yes; socket.onerror = no; });
  let id = 0;
  const pending = new Map();
  socket.onmessage = event => {
    const message = JSON.parse(event.data);
    if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text);
    if (!message.id) return;
    const request = pending.get(message.id);
    if (!request) return;
    pending.delete(message.id); clearTimeout(request.timer);
    if (message.error) request.no(new Error(JSON.stringify(message.error))); else request.yes(message.result);
  };
  send = (method, params = {}) => new Promise((yes, no) => {
    const requestId = ++id;
    const timer = setTimeout(() => { pending.delete(requestId); no(new Error(`CDP timeout: ${method}`)); }, 90000);
    pending.set(requestId, { yes, no, timer }); socket.send(JSON.stringify({ id: requestId, method, params }));
  });
  evaluate = async expression => {
    const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, timeout: 80000 });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
    return result.result.value;
  };
  await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await mkdir(output, { recursive: true });
  await send('Page.navigate', { url: origin });
  await waitUntil("!!document.querySelector('.auth-form input[type=email]')");
  const scenes = ['ENTRY', 'PLANET_SELECT', 'SESSION_SELECT', 'PLANET', 'EMBER_PLANET'];
  for (const scene of scenes) await reloadFrom(scene, 'ENTRY', 'signed out');
  await screenshot('signed-out.png');

  await evaluate(`(async()=>{const sdk=await import('/node_modules/.vite/deps/firebase_auth.js');await sdk.signInAnonymously(${firebaseAuth});})()`);
  testUid = await evaluate(`(async()=>${firebaseAuth}.currentUser.uid)()`);
  accountCreated = true;
  try {
    await reloadFrom('PLANET', 'ENTRY', 'anonymous session');
  } finally {
    await evaluate(`(async()=>{const auth=${firebaseAuth};if(auth.currentUser?.uid!==${JSON.stringify(testUid)})throw new Error('Unexpected guest identity');await (await import('/node_modules/.vite/deps/firebase_auth.js')).deleteUser(auth.currentUser);})()`);
    accountCreated = false;
  }
  await reloadFrom('ENTRY', 'ENTRY', 'after guest cleanup');

  // Exercise the real signup form, then use its Firebase login on subsequent reloads.
  await evaluate("document.querySelectorAll('[role=tab]')[1].click()");
  await waitUntil("!!document.querySelector('.auth-form input[type=email]') && document.querySelectorAll('.auth-form input[type=password]').length === 2");
  await evaluate(`(() => {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    for (const input of document.querySelectorAll('.auth-form input')) {
      set.call(input, input.type === 'email' ? ${JSON.stringify(email)} : ${JSON.stringify(password)});
      input.dispatchEvent(new Event('input', {bubbles:true}));
    }
  })()`);
  await evaluate("document.querySelector('.auth-form').requestSubmit()");
  await waitUntil(`(async()=>${authState}.isAuthenticated)()`);
  accountCreated = true;
  testUid = await evaluate(`(async()=>${firebaseAuth}.currentUser.uid)()`);
  await evaluate(`(async()=>{await (await import('/src/features/accounts/auth/services/authService.ts')).signOut();})()`);
  await waitUntil("!!document.querySelector('.auth-form input[type=email]')");
  await evaluate("document.querySelectorAll('[role=tab]')[0].click()");
  await waitUntil("document.querySelectorAll('.auth-form input[type=password]').length === 1");
  await evaluate(`(() => {const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;for(const input of document.querySelectorAll('.auth-form input')){set.call(input,input.type==='email'?${JSON.stringify(email)}:${JSON.stringify(password)});input.dispatchEvent(new Event('input',{bubbles:true}));}})()`);
  await evaluate("document.querySelector('.auth-form').requestSubmit()");
  await waitUntil(`(async()=>${authState}.isAuthenticated)()`);
  assert.equal(await evaluate(`(async()=>${firebaseAuth}.currentUser.uid)()`), testUid);
  await evaluate(`(async()=>{ const {apiBaseUrl}=await import('/src/global/utils/backendOrigin.ts');const token=await ${firebaseAuth}.currentUser.getIdToken();const response=await fetch(apiBaseUrl+'/api/users/me',{method:'PATCH',credentials:'include',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({lastEntryNickname:'Refresh Browser Test'})});if(!response.ok)throw new Error('Profile setup failed: '+response.status);})()`);
  for (const scene of scenes) {
    await reloadFrom(scene, 'PLANET_SELECT', 'member session');
    assert.equal(results.at(-1).authenticated, true);
    assert.equal(results.at(-1).nickname, 'Refresh Browser Test');
  }
  await waitUntil("document.querySelector('.ps__actions button')?.textContent === 'Select Planet'", 90000);
  await waitUntil("!document.querySelector('.planet-loader') && !document.querySelector('.ps__title')?.closest('[inert]')", 90000);
  await screenshot('member-restored.png');

  // Delete only the account created by this run, before testing signed-out refresh.
  await evaluate(`(async()=>{const auth=${firebaseAuth};if(auth.currentUser?.uid!==${JSON.stringify(testUid)})throw new Error('Unexpected cleanup identity');const {apiBaseUrl}=await import('/src/global/utils/backendOrigin.ts');const token=await auth.currentUser.getIdToken();const r=await fetch(apiBaseUrl+'/api/users/me',{method:'DELETE',credentials:'include',headers:{Authorization:'Bearer '+token}});if(!r.ok)throw new Error('Profile cleanup failed: '+r.status);const sdk=await import('/node_modules/.vite/deps/firebase_auth.js');await sdk.deleteUser(auth.currentUser);await fetch(apiBaseUrl+'/api/auth/logout',{method:'POST',credentials:'include'});})()`);
  accountCreated = false;
  await reloadFrom('EMBER_PLANET', 'ENTRY', 'after logout');
  assert.deepEqual(errors, [], 'No uncaught browser exceptions');
} finally {
  if (accountCreated && evaluate) {
    try {
      // Recover our own test login if a failed login assertion left the browser signed out.
      await evaluate(`(async()=>{if(!${firebaseAuth}.currentUser)await (await import('/src/features/accounts/auth/services/authService.ts')).signIn(${JSON.stringify(email)},${JSON.stringify(password)});})()`);
      await evaluate(`(async()=>{const auth=${firebaseAuth};if(auth.currentUser?.uid!==${JSON.stringify(testUid)})throw new Error('Unexpected cleanup identity');const {apiBaseUrl}=await import('/src/global/utils/backendOrigin.ts');const token=await auth.currentUser.getIdToken();const r=await fetch(apiBaseUrl+'/api/users/me',{method:'DELETE',credentials:'include',headers:{Authorization:'Bearer '+token}});if(!r.ok)throw new Error('Profile cleanup failed');await (await import('/node_modules/.vite/deps/firebase_auth.js')).deleteUser(auth.currentUser);await fetch(apiBaseUrl+'/api/auth/logout',{method:'POST',credentials:'include'});})()`);
      accountCreated = false;
    } catch (error) { console.error('Temporary account cleanup failed:', error.message); }
  }
  await mkdir(output, { recursive: true });
  await writeFile(join(output, 'report.json'), JSON.stringify({ origin, results, errors, temporaryAccountRemoved: !accountCreated }, null, 2) + '\n');
  if (send) await send('Browser.close').catch(() => {});
  socket?.close(); chrome.kill();
}
assert.equal(accountCreated, false, 'Temporary account must be removed');
console.log(`Completed ${results.length} real-browser refresh checks. Report: ${output}`);
