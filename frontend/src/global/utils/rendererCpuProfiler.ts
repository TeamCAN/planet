import type { Camera, Object3D } from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import { celestialVisualScene } from '@/features/time/celestialScene';
import { beginCpuSection, endCpuSection, isCpuFrameProfilerActive, recordCpuCounter, recordCpuSection } from './cpuFrameProfiler';

export function installRendererCpuProfiler(
  renderer: WebGPURenderer,
  mainScene: Object3D,
  getCamera: () => Camera,
): () => void {
  const originalRender = renderer.render;
  const originalCompute = renderer.compute;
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
      ? camera === getCamera() ? 'Main view render' : 'Shadow/aux render'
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
  return () => {
    if (renderer.render === measuredRender) renderer.render = originalRender;
    if (renderer.compute === measuredCompute) renderer.compute = originalCompute;
  };
}
