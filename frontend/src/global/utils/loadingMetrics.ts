/**
 * 진입 로딩 계측.
 * - entry: 페이지 진입 → Entry 조작 가능
 * - select: Entry 확인 → 행성 선택 조작 가능
 * - landing: 행성 선택 → 플레이어 조작 가능
 * - restore: 새로고침으로 선택 화면·게임에 바로 복귀 → 조작 가능
 * - prewarm: Entry에서 입장 의도가 보인 뒤 선택 화면 사전 준비(코드·텍스처·지형)
 * 개발 빌드이거나 주소에 ?loadingMetrics 가 있을 때만 동작한다.
 */
export type LoadingSegment = 'entry' | 'select' | 'landing' | 'restore' | 'prewarm';
export type LoadingContext = Record<string, string | number | boolean>;

interface ResourceSummary {
  count: number;
  transferKb: number;
  sizeKb: number;
  lastEndMs: number;
}

export interface LoadingRun {
  segment: LoadingSegment;
  recordedAt: number;
  totalMs: number;
  steps: { name: string; atMs: number; deltaMs: number }[];
  framesOver50Ms: number;
  worstFrameMs: number;
  /** 50ms 초과 프레임의 [구간 시작 기준 시각, 길이] */
  longFrames?: [number, number][];
  /** 측정 중 탭이 가려져 수치를 신뢰할 수 없는 실행 */
  hidden: boolean;
  context: LoadingContext;
  resources: Record<string, ResourceSummary>;
}

interface ActiveSegment {
  startedAt: number;
  endedAt: number | null;
  awaiting: string[];
  steps: { name: string; at: number }[];
  context: LoadingContext;
  framesOver50Ms: number;
  worstFrameMs: number;
  longFrames: [number, number][];
  hidden: boolean;
}

const LONG_FRAME_MS = 50;
const MAX_SEGMENT_MS = 120_000;
const MAX_STORED_RUNS = 60;
const MAX_LONG_FRAMES = 300;
const STORAGE_KEY = 'planet.loading-metrics.runs';

const enabled = typeof performance !== 'undefined' && (
  Boolean(import.meta.env?.DEV)
  || new URLSearchParams(globalThis.location?.search ?? '').has('loadingMetrics')
);
const activeSegments = new Map<LoadingSegment, ActiveSegment>();
let frameHandle = 0;
let lastFrameAt = 0;

const round = (value: number) => Math.round(value * 10) / 10;

// TEMP: 기준선 측정용 단계별 실시간 로그. 측정이 끝나면 logStep과 호출부를 제거한다.
function logStep(segment: LoadingSegment, state: ActiveSegment, name: string, at: number): void {
  const previous = state.steps.at(-1)?.at ?? state.startedAt;
  const clock = new Date(performance.timeOrigin + at);
  const time = `${clock.toTimeString().slice(0, 8)}.${String(clock.getMilliseconds()).padStart(3, '0')}`;
  console.info(`[Loading step] ${time} ${segment} +${(at - state.startedAt).toFixed(1)}ms (Δ${(at - previous).toFixed(1)}ms) ${name}`);
}

export function beginLoadingSegment(
  segment: LoadingSegment,
  context: LoadingContext = {},
  startedAt = performance.now(),
): void {
  if (!enabled) return;
  const state: ActiveSegment = {
    startedAt, endedAt: null, awaiting: [], steps: [], context: { ...context },
    framesOver50Ms: 0, worstFrameMs: 0, longFrames: [], hidden: false,
  };
  activeSegments.set(segment, state);
  logStep(segment, state, 'START', startedAt);
  performance.mark(`planet:${segment}:start`, { startTime: startedAt });
  startFrameMonitor();
}

/** 진행 중인 구간에 단계 기록. 같은 이름은 구간마다 처음 한 번만 남긴다. */
export function markLoading(name: string, context?: LoadingContext): void {
  if (!enabled || activeSegments.size === 0) return;
  const at = performance.now();
  performance.mark(`planet:${name}`, { startTime: at });
  for (const [segment, state] of [...activeSegments]) {
    if (state.steps.some((step) => step.name === name)) continue;
    // 종료된 구간은 기다리던 단계만 받아 다음 구간의 단계가 섞이지 않게 한다.
    if (state.endedAt !== null && !state.awaiting.includes(name)) continue;
    logStep(segment, state, name, at);
    state.steps.push({ name, at });
    if (context) Object.assign(state.context, context);
    if (state.endedAt !== null && isSettled(state)) report(segment, state);
  }
}

/**
 * 구간 종료. awaiting 단계가 아직 남아 있으면 종료 시각만 확정하고
 * 해당 단계가 기록될 때 결과를 낸다.
 */
export function endLoadingSegment(
  segment: LoadingSegment,
  context?: LoadingContext,
  awaiting: string[] = [],
): void {
  const state = activeSegments.get(segment);
  if (!state || state.endedAt !== null) return;
  state.endedAt = performance.now();
  logStep(segment, state, 'END', state.endedAt);
  state.awaiting = awaiting;
  if (context) Object.assign(state.context, context);
  performance.measure(`planet:${segment}`, { start: state.startedAt, end: state.endedAt });
  if (isSettled(state)) report(segment, state);
}

export function cancelLoadingSegment(segment: LoadingSegment): void {
  activeSegments.delete(segment);
}

export function readLoadingRuns(): LoadingRun[] {
  try {
    return JSON.parse(globalThis.localStorage?.getItem(STORAGE_KEY) ?? '[]') as LoadingRun[];
  } catch {
    return [];
  }
}

export function clearLoadingRuns(): void {
  try { globalThis.localStorage?.removeItem(STORAGE_KEY); } catch { /* 저장소 차단 환경 */ }
}

/** 같은 구간·조건의 실행끼리 묶어 중앙값을 낸다. 탭이 가려졌던 실행은 제외한다. */
export function summarizeLoadingRuns(runs: LoadingRun[] = readLoadingRuns()): Record<string, string | number>[] {
  const groups = new Map<string, LoadingRun[]>();
  for (const run of runs) {
    if (run.hidden) continue;
    const condition = Object.keys(run.context).sort().map((key) => `${key}=${run.context[key]}`).join(' ');
    const key = condition ? `${run.segment} ${condition}` : run.segment;
    groups.set(key, [...groups.get(key) ?? [], run]);
  }
  return [...groups].map(([group, grouped]) => {
    const row: Record<string, string | number> = {
      group,
      runs: grouped.length,
      totalMs: median(grouped.map((run) => run.totalMs)),
      framesOver50Ms: median(grouped.map((run) => run.framesOver50Ms)),
    };
    const stepNames = new Set(grouped.flatMap((run) => run.steps.map((step) => step.name)));
    for (const name of stepNames) {
      row[name] = median(grouped.flatMap((run) => run.steps.filter((step) => step.name === name).map((step) => step.deltaMs)));
    }
    return row;
  });
}

/**
 * 다른 빌드에서 복사한 실행 기록과 현재 기록을 구간·단계별로 비교한다.
 * 단계 값은 구간 시작부터 그 단계가 끝날 때까지의 시간(중앙값)이다.
 */
export function compareLoadingRuns(
  baseline: LoadingRun[] | string,
  current: LoadingRun[] = readLoadingRuns(),
): Record<string, string | number>[] {
  const before = (typeof baseline === 'string' ? JSON.parse(baseline) as LoadingRun[] : baseline).filter((run) => !run.hidden);
  const after = current.filter((run) => !run.hidden);
  const value = (values: number[]) => values.length ? median(values) : '-';
  const row = (segment: string, step: string, beforeValues: number[], afterValues: number[]) => {
    const beforeMs = value(beforeValues);
    const afterMs = value(afterValues);
    return {
      segment, step, beforeMs, afterMs,
      diffMs: typeof beforeMs === 'number' && typeof afterMs === 'number' ? round(afterMs - beforeMs) : '-',
    };
  };
  const rows: Record<string, string | number>[] = [];
  for (const segment of new Set([...before, ...after].map((run) => run.segment))) {
    const beforeRuns = before.filter((run) => run.segment === segment);
    const afterRuns = after.filter((run) => run.segment === segment);
    if (!beforeRuns.length || !afterRuns.length) continue;
    rows.push(row(segment, `TOTAL (runs ${beforeRuns.length}→${afterRuns.length})`,
      beforeRuns.map((run) => run.totalMs), afterRuns.map((run) => run.totalMs)));
    rows.push(row(segment, 'framesOver50Ms',
      beforeRuns.map((run) => run.framesOver50Ms), afterRuns.map((run) => run.framesOver50Ms)));
    const steps = new Set([...afterRuns, ...beforeRuns].flatMap((run) => run.steps.map((step) => step.name)));
    const stepTimes = (runs: LoadingRun[], name: string) => runs.flatMap((run) =>
      run.steps.filter((step) => step.name === name).map((step) => step.atMs));
    for (const name of steps) rows.push(row(segment, name, stepTimes(beforeRuns, name), stepTimes(afterRuns, name)));
  }
  return rows;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return round(sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2);
}

function isSettled(state: ActiveSegment): boolean {
  return state.awaiting.every((name) => state.steps.some((step) => step.name === name));
}

function report(segment: LoadingSegment, state: ActiveSegment): void {
  activeSegments.delete(segment);
  const endedAt = state.endedAt ?? performance.now();
  let previous = state.startedAt;
  const steps = state.steps.map((step) => {
    const entry = { name: step.name, atMs: round(step.at - state.startedAt), deltaMs: round(step.at - previous) };
    previous = step.at;
    return entry;
  });
  const run: LoadingRun = {
    segment,
    recordedAt: Date.now(),
    totalMs: round(endedAt - state.startedAt),
    steps,
    framesOver50Ms: state.framesOver50Ms,
    worstFrameMs: round(state.worstFrameMs),
    longFrames: state.longFrames,
    hidden: state.hidden,
    context: state.context,
    resources: summarizeResources(state.startedAt, endedAt),
  };
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify([...readLoadingRuns(), run].slice(-MAX_STORED_RUNS)));
  } catch { /* 저장소 차단 환경 */ }
  console.info(`[Loading metrics] ${segment} ${run.totalMs}ms`, run);
  // TEMP: 단계별 소요 시간을 표로 바로 확인
  console.table(run.steps);
}

function summarizeResources(from: number, to: number): Record<string, ResourceSummary> {
  const summary: Record<string, ResourceSummary> = {};
  const entries = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
  for (const entry of entries) {
    if (entry.startTime < from || entry.startTime > to) continue;
    const path = entry.name.split(/[?#]/)[0];
    const kind = /\.(m?js|wasm)$/i.test(path) ? 'script'
      : /\.(png|jpe?g|webp|avif|svg|hdr|ktx2)$/i.test(path) ? 'image'
        : /\.(css|woff2?|ttf)$/i.test(path) ? 'style' : 'other';
    const group = summary[kind] ??= { count: 0, transferKb: 0, sizeKb: 0, lastEndMs: 0 };
    group.count += 1;
    group.transferKb = round(group.transferKb + entry.transferSize / 1024);
    group.sizeKb = round(group.sizeKb + entry.encodedBodySize / 1024);
    group.lastEndMs = Math.max(group.lastEndMs, round(entry.responseEnd - from));
  }
  return summary;
}

function startFrameMonitor(): void {
  if (frameHandle || typeof requestAnimationFrame !== 'function') return;
  lastFrameAt = 0;
  frameHandle = requestAnimationFrame(monitorFrame);
}

function monitorFrame(now: number): void {
  const delta = lastFrameAt ? now - lastFrameAt : 0;
  lastFrameAt = now;
  for (const [segment, state] of [...activeSegments]) {
    if (now - state.startedAt > MAX_SEGMENT_MS) {
      // 끝나지 않는 구간 정리. 종료 시각이 확정된 구간은 남은 단계 없이 결과를 낸다.
      if (state.endedAt !== null) report(segment, state);
      else activeSegments.delete(segment);
      continue;
    }
    if (state.endedAt !== null) continue;
    if (delta > LONG_FRAME_MS) {
      state.framesOver50Ms += 1;
      if (state.longFrames.length < MAX_LONG_FRAMES) state.longFrames.push([round(now - delta - state.startedAt), round(delta)]);
    }
    state.worstFrameMs = Math.max(state.worstFrameMs, delta);
  }
  frameHandle = activeSegments.size ? requestAnimationFrame(monitorFrame) : 0;
}

if (enabled && typeof document !== 'undefined') {
  // 기본 250개 제한으로 게임 자산 요청 기록이 잘리지 않도록 확장
  performance.setResourceTimingBufferSize(1000);
  document.addEventListener('visibilitychange', () => {
    lastFrameAt = 0;
    if (!document.hidden) return;
    activeSegments.forEach((state) => { if (state.endedAt === null) state.hidden = true; });
  });
  Object.assign(window, {
    planetLoadingMetrics: {
      runs: readLoadingRuns,
      summary: () => console.table(summarizeLoadingRuns()),
      // 개선 전 빌드에서 copy(JSON.stringify(planetLoadingMetrics.runs()))로 복사한 값을 넣는다
      compare: (baseline: LoadingRun[] | string) => console.table(compareLoadingRuns(baseline)),
      clear: clearLoadingRuns,
    },
  });
}
