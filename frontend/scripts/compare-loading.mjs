// 로딩 시간 자동 비교.
// 기준 git ref(개선 전)와 현재 작업 트리(개선 후)를 빌드한 뒤, 헤드리스 Chrome으로
// Entry → 게스트 입장 → 행성 선택 → Snow 착륙을 번갈아 반복 측정하고 단계별 중앙값을 비교한다.
//
// 사용: npm run measure:loading -- [--baseline <git ref>] [--runs 3] [--dwell 5000] [--skip-build]
//        [--query a=1] [--baseline-query b=1]
// - 기준 ref 기본값: feature/loading-metrics/donghyeok (dev + 측정 로그)
// - --baseline WORKTREE: 현재 작업 트리를 양쪽에 쓰고 주소 파라미터(--query/--baseline-query)만 바꿔 비교
// - 백엔드가 실행 중이면 온라인, 아니면 오프라인 흐름으로 측정된다.
// - 같은 PC의 다른 프로그램 부하가 수치에 섞이므로 개선 전·후를 번갈아 실행한다.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { copyFile, mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:net';

const frontendRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = resolve(frontendRoot, '..');
const chromePath = process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const argument = (name, fallback) => {
  const index = process.argv.indexOf(`--${name}`);
  return index > 0 ? process.argv[index + 1] : fallback;
};
const baselineRef = argument('baseline', 'feature/loading-metrics/donghyeok');
const runCount = Number(argument('runs', '3'));
const dwellMs = Number(argument('dwell', '5000'));
const skipBuild = process.argv.includes('--skip-build');
const afterQuery = argument('query', '');
const beforeQuery = argument('baseline-query', '');
const sameTree = baselineRef === 'WORKTREE';
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

async function freePort() {
  const server = createServer();
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const { port } = server.address();
  await new Promise((done) => server.close(done));
  return port;
}

function git(args) {
  const result = spawnSync('git', args, { cwd: repoRoot, encoding: 'buffer', maxBuffer: 1024 * 1024 * 1024 });
  if (result.status !== 0) throw new Error(`git ${args.join(' ')} 실패: ${result.stderr.toString()}`);
  return result.stdout;
}

// git archive가 만든 tar를 풀어 쓴다(pax 확장 헤더의 긴 경로 포함)
async function extractTar(buffer, destination) {
  let offset = 0;
  let longPath = null;
  while (offset + 512 <= buffer.length) {
    const header = buffer.subarray(offset, offset + 512);
    if (header.every((byte) => byte === 0)) break;
    const field = (start, length) => header.subarray(start, start + length).toString('utf8').replace(/\0.*$/s, '');
    const size = parseInt(field(124, 12).trim() || '0', 8);
    const type = field(156, 1) || '0';
    const body = buffer.subarray(offset + 512, offset + 512 + size);
    offset += 512 + Math.ceil(size / 512) * 512;
    if (type === 'x') {
      longPath = /\d+ path=([^\n]*)\n/.exec(body.toString('utf8'))?.[1] ?? null;
      continue;
    }
    if (type === 'g') continue;
    const prefix = field(345, 155);
    const name = longPath ?? (prefix ? `${prefix}/${field(0, 100)}` : field(0, 100));
    longPath = null;
    const target = join(destination, name);
    if (type === '5') await mkdir(target, { recursive: true });
    else if (type === '0') {
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, body);
    }
  }
}

async function prepareBaseline() {
  const commit = git(['rev-parse', '--short', baselineRef]).toString().trim();
  const directory = join(tmpdir(), 'planet-loading-baseline', commit);
  const frontend = join(directory, 'frontend');
  if (!existsSync(join(frontend, 'package.json'))) {
    // 이미지·오디오 자산은 커서 받지 않고 현재 저장소의 자산 폴더를 연결한다
    const archive = git(['archive', '--format=tar', baselineRef, '--', 'frontend', 'backend/src/main/resources',
      ':(exclude)frontend/public/assets']);
    await extractTar(archive, directory);
    await symlink(join(frontendRoot, 'node_modules'), join(frontend, 'node_modules'), 'junction');
    await symlink(join(frontendRoot, 'public', 'assets'), join(frontend, 'public', 'assets'), 'junction');
    if (existsSync(join(frontendRoot, '.env'))) await copyFile(join(frontendRoot, '.env'), join(frontend, '.env'));
  }
  return { commit, frontend };
}

function build(frontend, label) {
  console.log(`[build] ${label}`);
  const result = spawnSync(process.execPath, [join(frontend, 'node_modules/vite/bin/vite.js'), 'build', '--logLevel', 'error'],
    { cwd: frontend, stdio: 'inherit' });
  if (result.status !== 0) throw new Error(`${label} 빌드 실패`);
}

async function waitForUrl(url) {
  for (let attempt = 0; attempt < 150; attempt++) {
    try { if ((await fetch(url)).ok) return; } catch { /* 시작 중 */ }
    await sleep(200);
  }
  throw new Error(`응답 없음: ${url}`);
}

/** 한 번의 Entry → 선택 → Snow 착륙 흐름을 측정하고 기록된 구간을 돌려준다 */
async function measureOnce(frontend, query) {
  const previewPort = await freePort();
  const debugPort = await freePort();
  const origin = `http://localhost:${previewPort}`;
  const preview = spawn(process.execPath, [join(frontend, 'node_modules/vite/bin/vite.js'), 'preview', '--host', 'localhost',
    '--port', String(previewPort), '--strictPort'], { cwd: frontend, windowsHide: true, stdio: 'ignore' });
  const profile = await mkdtemp(join(tmpdir(), 'planet-measure-'));
  const chrome = spawn(chromePath, ['--headless=new', '--no-first-run', '--no-default-browser-check',
    `--remote-debugging-port=${debugPort}`, `--user-data-dir=${profile}`, '--enable-unsafe-webgpu', '--window-size=1600,900',
    'about:blank'], { windowsHide: true, stdio: 'ignore' });
  const errors = [];
  const consoleLines = [];
  let socket;
  try {
    await waitForUrl(`${origin}/`);
    await waitForUrl(`http://127.0.0.1:${debugPort}/json/version`);
    const target = await (await fetch(`http://127.0.0.1:${debugPort}/json/new?about:blank`, { method: 'PUT' })).json();
    socket = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((done, fail) => { socket.onopen = done; socket.onerror = fail; });
    let id = 0;
    const pending = new Map();
    socket.onmessage = (event) => {
      const message = JSON.parse(event.data);
      if (message.id) {
        const request = pending.get(message.id);
        pending.delete(message.id);
        if (message.error) request.reject(new Error(JSON.stringify(message.error)));
        else request.resolve(message.result);
      } else if (message.method === 'Runtime.consoleAPICalled') {
        const text = message.params.args.map((arg) => arg.value ?? arg.description ?? '').join(' ');
        if (text.startsWith('[Loading step]') || message.params.type === 'error' || message.params.type === 'warning') {
          consoleLines.push(`${message.params.type}: ${text.split('\n')[0].slice(0, 200)}`);
        }
      } else if (message.method === 'Runtime.exceptionThrown') {
        const details = message.params.exceptionDetails;
        errors.push((details.exception?.description ?? details.text).split('\n')[0]);
      }
    };
    const send = (method, params = {}) => new Promise((done, fail) => {
      const requestId = ++id;
      pending.set(requestId, { resolve: done, reject: fail });
      socket.send(JSON.stringify({ id: requestId, method, params }));
    });
    const evaluate = async (expression) =>
      (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result.value;
    const until = async (expression, timeoutMs) => {
      const startedAt = Date.now();
      while (Date.now() - startedAt < timeoutMs) {
        if (await evaluate(expression)) return true;
        await sleep(100);
      }
      return false;
    };
    // pointerdown까지 발생하는 실제 마우스 입력으로 조작
    const click = async (selector) => {
      const point = JSON.parse(await evaluate(`JSON.stringify((() => { const r = ${selector}.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })())`));
      for (const type of ['mousePressed', 'mouseReleased']) {
        await send('Input.dispatchMouseEvent', { type, x: point.x, y: point.y, button: 'left', clickCount: 1 });
      }
    };
    const hasRun = (segment) => `(window.planetLoadingMetrics?.runs() ?? []).some((run) => run.segment === '${segment}')`;
    const buttonWithText = (pattern) => `[...document.querySelectorAll('button')].find((b) => ${pattern}.test(b.textContent) && !b.disabled)`;

    await send('Runtime.enable');
    await send('Page.enable');
    await send('Page.navigate', { url: `${origin}/?loadingMetrics${query ? `&${query}` : ''}` });
    if (!await until(`!!${buttonWithText('/Guest/')}`, 30000)) throw new Error('Entry 화면이 뜨지 않음');
    await click(buttonWithText('/Guest/'));
    const interactedAt = Date.now();
    if (!await until("!!document.querySelector('#entry-nickname')", 5000)) throw new Error('닉네임 입력란이 뜨지 않음');
    await click("document.querySelector('#entry-nickname')");
    await send('Input.insertText', { text: 'measure' });
    await sleep(Math.max(0, dwellMs - (Date.now() - interactedAt)));
    await click("document.querySelector('.es__nickname-form button[type=submit]')");
    if (!await until(hasRun('select'), 180000)) throw new Error('선택 화면 로딩이 끝나지 않음');
    // 빌드마다 '조작 가능' 기록 시점이 다를 수 있으므로, Select 버튼이 실제로 드러나 눌릴 수 있게 된 시각을 따로 잰다
    const selectEndedAt = Date.now();
    const selectButton = buttonWithText('/Select Planet/');
    const reachable = `(() => { const b = ${selectButton}; if (!b || b.closest('[inert]')) return false;
      const r = b.getBoundingClientRect(); const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return !!hit && b.contains(hit); })()`;
    if (!await until(reachable, 10000)) throw new Error('Select 버튼이 드러나지 않음');
    const clickableAfterMs = Date.now() - selectEndedAt;
    await click(selectButton);
    if (!await until(hasRun('landing'), 240000)) {
      // 무한 로딩 진단: 마지막 단계 로그와 화면 상태를 남긴다
      const state = await evaluate(`JSON.stringify({
        scene: JSON.parse(localStorage.getItem('scene-storage') ?? '{}').state?.currentScene,
        button: [...document.querySelectorAll('button')].map((b) => b.textContent + (b.disabled ? '(disabled)' : '')).join(' | '),
        error: document.querySelector('.ps__error')?.textContent ?? null,
        loader: !!document.querySelector('.planet-loader'),
      })`);
      throw new Error(`착륙이 끝나지 않음 ${state}\n    ${consoleLines.slice(-12).join('\n    ')}`);
    }
    const runs = JSON.parse(await evaluate('JSON.stringify(window.planetLoadingMetrics.runs())'));
    const select = runs.findLast((run) => run.segment === 'select');
    if (select) select.steps.push({ name: 'select-button-clickable', atMs: Math.round(select.totalMs + clickableAfterMs), deltaMs: clickableAfterMs });
    return { runs, errors };
  } finally {
    socket?.close();
    chrome.kill();
    preview.kill();
    await sleep(500);
    await rm(profile, { recursive: true, force: true }).catch(() => undefined);
  }
}

function median(values) {
  if (!values.length) return '-';
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return Math.round((sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2) * 10) / 10;
}

function compare(before, after) {
  const rows = [];
  for (const segment of ['entry', 'prewarm', 'select', 'landing']) {
    const beforeRuns = before.filter((run) => run.segment === segment && !run.hidden);
    const afterRuns = after.filter((run) => run.segment === segment && !run.hidden);
    if (!beforeRuns.length && !afterRuns.length) continue;
    const row = (step, pick) => {
      const beforeMs = median(beforeRuns.flatMap(pick));
      const afterMs = median(afterRuns.flatMap(pick));
      const diffMs = typeof beforeMs === 'number' && typeof afterMs === 'number' ? Math.round((afterMs - beforeMs) * 10) / 10 : '-';
      rows.push({ segment, step, beforeMs, afterMs, diffMs });
    };
    row(`TOTAL (runs ${beforeRuns.length}→${afterRuns.length})`, (run) => [run.totalMs]);
    row('framesOver50Ms', (run) => [run.framesOver50Ms]);
    if (segment === 'landing') {
      // 클릭 후 비행 시작 전까지(선택 화면에서 기다리는 동안)의 끊김
      const beforeFlight = (run) => {
        const flightAt = run.steps.find((step) => step.name === 'flight-start')?.atMs ?? Infinity;
        return (run.longFrames ?? []).filter(([at]) => at < flightAt);
      };
      row('waitFramesOver50Ms', (run) => run.longFrames ? [beforeFlight(run).length] : []);
      row('waitWorstFrameMs', (run) => run.longFrames ? [Math.max(0, ...beforeFlight(run).map(([, duration]) => duration))] : []);
    }
    const steps = new Set([...afterRuns, ...beforeRuns].flatMap((run) => run.steps.map((step) => step.name)));
    for (const name of steps) row(name, (run) => run.steps.filter((step) => step.name === name).map((step) => step.atMs));
  }
  return rows;
}

const baseline = sameTree ? { commit: 'WORKTREE', frontend: frontendRoot } : await prepareBaseline();
if (!skipBuild) {
  if (!sameTree) build(baseline.frontend, `개선 전 ${baselineRef} (${baseline.commit})`);
  build(frontendRoot, '개선 후 (현재 작업 트리)');
}
const results = { before: [], after: [] };
for (let round = 1; round <= runCount; round++) {
  for (const [label, frontend, query] of [['before', baseline.frontend, beforeQuery], ['after', frontendRoot, afterQuery]]) {
    process.stdout.write(`[측정 ${round}/${runCount}] ${label} ... `);
    try {
      const { runs, errors } = await measureOnce(frontend, query);
      results[label].push(...runs);
      const total = (segment) => runs.find((run) => run.segment === segment)?.totalMs;
      console.log(`select ${total('select')}ms, landing ${total('landing')}ms${errors.length ? `, 오류 ${errors.length}건: ${errors[0]}` : ''}`);
    } catch (error) {
      console.log(`실패: ${error.message}`);
    }
  }
}
const output = join(tmpdir(), `planet-loading-compare-${Date.now()}.json`);
await writeFile(output, JSON.stringify({ baselineRef, baselineCommit: baseline.commit, dwellMs, ...results }, null, 2));
console.log(`\n기준: ${baselineRef} (${baseline.commit})${beforeQuery ? ` ?${beforeQuery}` : ''} / 비교: 현재 작업 트리${afterQuery ? ` ?${afterQuery}` : ''} / Entry 체류 ${dwellMs}ms`);
console.table(compare(results.before, results.after));
console.log(`원본 기록: ${output}`);
