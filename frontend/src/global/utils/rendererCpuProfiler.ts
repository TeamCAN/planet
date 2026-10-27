import type { Camera, Object3D } from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import { celestialVisualScene } from '@/features/time/celestialScene';
import { beginCpuSection, endCpuSection, isCpuFrameProfilerActive, recordCpuCounter, recordCpuSection, recordCpuTask } from './cpuFrameProfiler';

export function installRendererCpuProfiler(
  renderer: WebGPURenderer,
  mainScene: Object3D,
  getCamera: () => Camera,
): () => void {
  const originalRender = renderer.render;
  const originalCompute = renderer.compute;
  const originalRenderObject = renderer.renderObject;
  const measuredRenderObject: typeof renderer.renderObject = function (...args) {
    if (!isCpuFrameProfilerActive()) return originalRenderObject.apply(renderer, args);
    const startedAt = performance.now();
    try { return originalRenderObject.apply(renderer, args); }
    finally {
      const elapsedMs = performance.now() - startedAt;
      // 전체 합계에 중복 가산하지 않고 느린 draw의 대상만 타임라인에 기록
      if (elapsedMs >= 1) {
        const [object, , camera, , material] = args;
        const path: string[] = [];
        for (let node: Object3D | null = object; node && path.length < 8; node = node.parent) path.unshift(node.name || node.type);
        recordCpuTask('Slow render object', startedAt, elapsedMs, {
          object: path.join('/'), camera: camera.name || camera.type,
          material: material.type, materialVersion: material.version,
        });
      }
    }
  };
  const measuredCompute: typeof renderer.compute = function (...args) {
    const scope = beginCpuSection('Compute submit CPU');
    try { return originalCompute.apply(renderer, args); }
    finally { endCpuSection(scope); }
  };
  const renderStack: Array<{ childMs: number; childDraws: number }> = [];
  const measuredRender: typeof renderer.render = (scene, camera) => {
    const profiling = isCpuFrameProfilerActive();
    if (!profiling) return originalRender.call(renderer, scene, camera);
    const startedAt = performance.now();
    const startedDraws = renderer.info.render.drawCalls;
    const name = scene === mainScene
      ? camera === getCamera() ? 'Main view render'
        : camera.name === 'RearViewCamera' ? 'Rear view render' : 'Shadow/aux render'
      : scene === celestialVisualScene
        ? 'Celestial render'
        : scene.name === 'water-depth-scene'
          ? 'Water depth render'
          : scene.name === 'Post-Processing'
            ? 'Output quad render'
            : 'Other render call';
    const scope = beginCpuSection(`${name} inclusive`);
    const sample = { childMs: 0, childDraws: 0 };
    renderStack.push(sample);
    try {
      return originalRender.call(renderer, scene, camera);
    } finally {
      const elapsedMs = performance.now() - startedAt;
      const totalDraws = renderer.info.render.drawCalls - startedDraws;
      renderStack.pop();
      const parent = renderStack[renderStack.length - 1];
      if (parent) {
        parent.childMs += elapsedMs;
        parent.childDraws += totalDraws;
      }
      endCpuSection(scope);
      recordCpuSection(name, Math.max(0, elapsedMs - sample.childMs));
      recordCpuCounter(`${name} draws`, Math.max(0, totalDraws - sample.childDraws));
      if (scene === mainScene && camera.name.startsWith('planet-csm-shadow-')) {
        recordCpuSection(camera.name, Math.max(0, elapsedMs - sample.childMs));
        recordCpuCounter(`${camera.name} draws`, Math.max(0, totalDraws - sample.childDraws));
      }
    }
  };
  renderer.render = measuredRender;
  renderer.compute = measuredCompute;
  if (typeof originalRenderObject === 'function') renderer.renderObject = measuredRenderObject;
  return () => {
    if (renderer.render === measuredRender) renderer.render = originalRender;
    if (renderer.compute === measuredCompute) renderer.compute = originalCompute;
    if (renderer.renderObject === measuredRenderObject) renderer.renderObject = originalRenderObject;
  };
}
