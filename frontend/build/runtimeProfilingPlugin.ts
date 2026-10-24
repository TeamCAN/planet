import type { Plugin } from 'vite';

function replaceOnce(source: string, anchor: string, replacement: string): string {
  if (source.split(anchor).length !== 2) throw new Error(`Runtime profiling adapter anchor changed: ${anchor}`);
  return source.replace(anchor, replacement);
}

export function patchRapierProfiling(source: string): string {
  let result = replaceOnce(source, 'const step = useCallback(dt => {', 'const step = useCallback(dt => {\nif (!isColliderWorldReady(worldProxy)) return;\nconst cpuTotal = beginCpuSection("Physics total");\ntry {');
  result = replaceOnce(result, 'world.step(eventQueue, hasHooks ? hooks : undefined);', 'const cpuStep = beginCpuSection("Physics step");\ntry { world.step(eventQueue, hasHooks ? hooks : undefined); } finally { endCpuSection(cpuStep); }');
  result = replaceOnce(result, '// Update meshes', 'const cpuBridge = beginCpuSection("Physics bridge");\ntry {\n// Update meshes');
  result = replaceOnce(result, 'eventQueue.drainCollisionEvents(', '} finally { endCpuSection(cpuBridge); }\nconst cpuEvents = beginCpuSection("Physics events");\ntry {\neventQueue.drainCollisionEvents(');
  result = replaceOnce(result, 'world.forEachActiveRigidBody(() => {\n      invalidate();', '} finally { endCpuSection(cpuEvents); }\nworld.forEachActiveRigidBody(() => {\n      invalidate();');
  result = replaceOnce(result, '}, [paused, timeStep, interpolate, worldProxy]);', '} finally { endCpuSection(cpuTotal); }\n}, [paused, timeStep, interpolate, worldProxy]);');
  return `import { isColliderWorldReady } from '@/global/utils/colliderReadiness';\nimport { beginCpuSection, endCpuSection } from '@/global/utils/cpuFrameProfiler';\n${result}`;
}

export function patchCoreVfxProfiling(source: string): string {
  const anchor = 'await renderer.computeAsync(';
  if (!source.includes(anchor)) throw new Error('core-vfx compute adapter anchor changed');
  let result = replaceOnce(source, '  async runUpdate(delta) {', '  async runUpdate(delta) {');
  const start = result.indexOf('  async runUpdate(delta) {'), end = result.indexOf('  autoEmit(delta) {', start);
  if (end < 0) throw new Error('core-vfx CPU update boundary changed');
  let update = result.slice(start, end);
  update = replaceOnce(update, 'const cpu = this.ensureCPUArrays();', 'const cpuVfx = beginCpuSection("VFX CPU simulation");\ntry {\nconst cpu = this.ensureCPUArrays();');
  update = replaceOnce(update, '} else {\n      const renderer = this.renderer;', '} finally { endCpuSection(cpuVfx); }\n} else {\n      const renderer = this.renderer;');
  result = result.slice(0, start) + update + result.slice(end);
  return `import { beginCpuSection, endCpuSection } from '@/global/utils/cpuFrameProfiler';\nimport { submitVfxCompute } from '@/global/utils/runtimeProfiling';\n${result.split(anchor).join('await submitVfxCompute(renderer, ')}`;
}

export function patchSocketProfiling(source: string): string {
  let result = replaceOnce(source, 'emitEvent(args) {', 'emitEvent(args) {\nconst cpuSocket = beginCpuSection("Socket dispatch");\ntry {');
  result = replaceOnce(result, 'this._lastOffset = args[args.length - 1];\n        }\n    }', 'this._lastOffset = args[args.length - 1];\n        }\n} finally { endCpuSection(cpuSocket); }\n    }');
  return `import { beginCpuSection, endCpuSection } from '@/global/utils/cpuFrameProfiler';\n${result}`;
}

// 설치 패키지의 실제 물리 동기화·이벤트와 비동기 재진입 제출 지점 계측
export function runtimeProfilingPlugin(): Plugin {
  return {
    name: 'runtime-cpu-boundaries', enforce: 'pre',
    transform(source, id) {
      const path = id.split('?')[0].replace(/\\/g, '/');
      if (path.endsWith('/@react-three/rapier/dist/react-three-rapier.esm.js')) return { code: patchRapierProfiling(source), map: null };
      if (path.endsWith('/core-vfx/dist/index.js')) return { code: patchCoreVfxProfiling(source), map: null };
      if (path.endsWith('/socket.io-client/build/esm/socket.js')) return { code: patchSocketProfiling(source), map: null };
      return null;
    },
  };
}
