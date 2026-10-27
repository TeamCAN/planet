import { beginCpuSection, endCpuSection } from './cpuFrameProfiler';

// GPU 완료 대기 시간을 제외한 computeAsync 호출의 동기 제출 비용만 기록
export function submitVfxCompute<T, R>(renderer: { computeAsync(node: T): R }, node: T): R {
  const scope = beginCpuSection('VFX compute submit');
  try { return renderer.computeAsync(node); }
  finally { endCpuSection(scope); }
}
