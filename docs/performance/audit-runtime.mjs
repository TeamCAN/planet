import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { performance } from 'node:perf_hooks';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const require = createRequire(path.join(root, 'frontend/package.json'));
const ts = require('typescript');
const roots = ['frontend/src', 'backend/src'];
const extensions = new Set(['.ts', '.tsx', '.js', '.mjs', '.cjs', '.java', '.css']);
const files = [];
function walk(directory) {
  for (const entry of fs.readdirSync(path.join(root, directory), { withFileTypes: true })) {
    const relative = `${directory}/${entry.name}`;
    if (entry.isDirectory()) walk(relative);
    else if (extensions.has(path.extname(entry.name))) files.push(relative);
  }
}
roots.forEach(walk);
files.sort();
const signals = [
  ['frame', /\buseFrame\s*\(/g],
  ['physics-hook', /\buse(?:Before|After)PhysicsStep\s*\(/g],
  ['rAF', /\brequestAnimationFrame\s*\(/g],
  ['timer', /\bsetInterval\s*\(/g],
  ['query', /\b(?:castRay\w*|castShape|intersectionsWithShape|projectPoint|intersectObjects|computeColliderMovement)\s*\(/g],
  ['traverse', /\.traverse\s*\(/g],
  ['upload', /\.needsUpdate\s*=\s*true/g],
  ['matrix', /\b(?:updateWorldMatrix|updateMatrixWorld|setMatrixAt)\s*\(/g],
  ['ecs', /\.query\s*\(/g],
];
const rows = files.map(file => {
  const source = fs.readFileSync(path.join(root, file), 'utf8');
  const matches = signals.flatMap(([name, regex]) => [...source.matchAll(regex)].map(match => ({
    name, line: source.slice(0, match.index).split('\n').length,
  })));
  return { file, lines: source.split('\n').length, matches };
});
const lines = [
  '# 런타임 CPU 조사 — 소스 탐색 목록', '',
  `목록 생성일: ${new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date())}. \`node docs/performance/audit-runtime.mjs --inventory-only\`로 목록만 재생성; 옵션 없이 실행하면 합성 벤치마크도 갱신.`, '',
  '이 목록은 모든 대상 소스의 **기계적 탐색 결과**이며, 모든 파일의 수작업 검토나 실제 실행을 뜻하지 않는다. 주석·문자열도 패턴에 잡힐 수 있다. 실행 경로를 따라 읽고 확인한 판단과 우선순위는 [최적화 계획](runtime-cpu-optimization-plan.md)에 기록했다.', '',
  `대상: frontend/src, backend/src의 TS/TSX/JS/MJS/CJS/Java/CSS ${rows.length}개 파일, ${rows.reduce((sum, row) => sum + row.lines, 0).toLocaleString('en-US')}개 행. 에셋·생성물·의존성·비밀 설정 제외. 테스트와 준비 코드도 목록에 포함하되 정상 플레이의 비용으로 단정하지 않는다.`, '',
  '## 반복 실행 진입점', '',
  '| 파일 | 신호와 행 |', '|---|---|',
];
for (const row of rows) {
  const recurring = row.matches.filter(match => ['frame', 'physics-hook', 'rAF', 'timer'].includes(match.name));
  if (recurring.length) lines.push(`| [${row.file}](../${row.file}) | ${recurring.map(match => `${match.name}:${match.line}`).join(', ')} |`);
}
lines.push('', '## 전체 소스 목록', '', '| 파일 | 행 수 | 탐색 신호 |', '|---|---:|---|');
for (const row of rows) {
  const counts = new Map();
  row.matches.forEach(match => counts.set(match.name, (counts.get(match.name) ?? 0) + 1));
  lines.push(`| [${row.file}](../${row.file}) | ${row.lines} | ${[...counts].map(([name, count]) => `${name} ${count}`).join(', ') || '직접 신호 없음'} |`);
}
fs.writeFileSync(path.join(root, 'docs/runtime-cpu-audit-inventory.md'), lines.join('\n') + '\n');

if (process.argv.includes('--inventory-only')) {
  console.log(JSON.stringify({ sourceFiles: rows.length, inventoryOnly: true }));
  process.exit(0);
}

// 실제 스트리밍 구현을 사용하되 Rapier 생성 비용을 제외한 순회 비용 측정
const streamPath = path.join(root, 'frontend/src/features/planet/objects/rendering/objectColliderStream.ts');
const compiled = ts.transpileModule(fs.readFileSync(streamPath, 'utf8'), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
}).outputText;
const { ObjectColliderStream } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);
const measurements = [];
for (const size of [1000, 5000, 10000, 25000]) {
  const stream = new ObjectColliderStream(() => {});
  const items = Array.from({ length: size }, (_, index) => {
    const y = 1 - 2 * (index + 0.5) / size;
    const angle = index * Math.PI * (3 - Math.sqrt(5));
    const radius = Math.sqrt(1 - y * y);
    return {
      position: [500 * radius * Math.cos(angle), 500 * y, 500 * radius * Math.sin(angle)],
      radius: 2,
      create: () => ({}),
    };
  });
  stream.register(items);
  const anchor = [0, 500, 0];
  for (let warmup = 0; warmup < 150; warmup++) stream.update(anchor);
  const samples = [];
  for (let iteration = 0; iteration < 500; iteration++) {
    const start = performance.now();
    stream.update(anchor);
    samples.push(performance.now() - start);
  }
  samples.sort((a, b) => a - b);
  measurements.push({
    registeredEntries: size,
    medianMs: Number(samples[250].toFixed(4)),
    p95Ms: Number(samples[474].toFixed(4)),
    maxMs: Number(samples[499].toFixed(4)),
  });
}
const report = {
  measuredAt: new Date().toISOString(),
  sourceFiles: rows.length,
  node: process.version,
  scenario: '정지 앵커, 반지름 500 구면, 균등 합성 배치, 생성·삭제 no-op, 150회 워밍업 및 500회 측정; 게임 실측 아님',
  measurements,
};
const reportJson = JSON.stringify(report, null, 2);
fs.writeFileSync(path.join(root, 'docs/performance/collider-stream-benchmark.json'), reportJson + '\n');
console.log(reportJson);
