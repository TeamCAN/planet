import assert from 'node:assert/strict';
import { BoxGeometry, Camera, Mesh, MeshBasicMaterial, Scene } from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import { installRendererCpuProfiler } from '../global/utils/rendererCpuProfiler';
import {
  beginCpuFrame, beginCpuSection, endCpuSection, finishCpuFrame,
  readCpuProfileCapture, setCpuFrameProfilerActive,
} from '../global/utils/cpuFrameProfiler';

let now = 0;
const originalPerformance = globalThis.performance;
Object.defineProperty(globalThis, 'performance', {
  configurable: true, value: { now: () => now, timeOrigin: 0 },
});
const main = new Scene();
const water = new Scene();
water.name = 'water-depth-scene';
const camera = new Camera();
const shadowCamera = new Camera();
shadowCamera.name = 'planet-csm-shadow-0';
const rearCamera = new Camera(); rearCamera.name = 'RearViewCamera';
let shouldThrow = false;
const mock = {
  info: { render: { drawCalls: 0 } },
  compute() { now += 2; },
  renderObject() { now += 3; },
  render(scene: Scene, view: Camera) {
    now += 1;
    this.info.render.drawCalls += 1;
    if (shouldThrow) throw new Error('render failed');
    if (scene === main && view === camera) this.render(main, shadowCamera);
    now += 1;
  },
};
const renderer = mock as unknown as WebGPURenderer;
const originalRender = renderer.render;
const originalRenderObject = renderer.renderObject;
const uninstall = installRendererCpuProfiler(renderer, main, () => camera);
try {
  setCpuFrameProfilerActive(true);
  beginCpuFrame();
  renderer.render(water, camera);
  const post = beginCpuSection('Render + post')!;
  now += 3;
  renderer.render(main, camera);
  now += 2;
  endCpuSection(post);
  finishCpuFrame();
  const frame = readCpuProfileCapture().frames[0];
  assert.equal(frame.sections['Water depth render'].inclusiveMs, 2);
  assert.equal(frame.sections['Render + post'].inclusiveMs, 9);
  assert.equal(frame.sections['Render + post'].selfMs, 5, 'Water pass cannot reduce post setup time');
  assert.equal(frame.sections['Main view render'].inclusiveMs, 2, 'Main self time excludes shadow');
  assert.equal(frame.sections['Main view render inclusive'].inclusiveMs, 4);
  assert.equal(frame.counters['Main view render draws'], 1);
  assert.equal(frame.counters['Shadow/aux render draws'], 1);
  assert.equal(frame.counters['planet-csm-shadow-0 draws'], 1);
  beginCpuFrame();
  renderer.render(main, rearCamera);
  finishCpuFrame();
  const rearFrame = readCpuProfileCapture().frames[1];
  assert.equal(rearFrame.sections['Rear view render'].inclusiveMs, 2);
  assert.equal(rearFrame.sections['Shadow/aux render'], undefined, 'Rear render must not inflate shadow CPU');
  assert.equal(rearFrame.counters['Rear view render draws'], 1);
  const mesh = new Mesh(new BoxGeometry(), new MeshBasicMaterial()); mesh.name = 'slow-fixture'; main.add(mesh);
  renderer.renderObject(mesh, main, rearCamera, mesh.geometry, mesh.material, { start: 0, count: 36, materialIndex: 0 }, null as never);
  const slowObject = readCpuProfileCapture().events.find(event => event.name === 'Slow render object');
  assert.equal(slowObject?.elapsedMs, 3);
  assert.equal(slowObject?.data?.object, 'Scene/slow-fixture');
  assert.equal(slowObject?.data?.camera, 'RearViewCamera');
  mesh.geometry.dispose(); mesh.material.dispose();
  shouldThrow = true;
  beginCpuFrame();
  assert.throws(() => renderer.render(main, camera), /render failed/);
  shouldThrow = false;
  renderer.render(main, camera);
  finishCpuFrame();
  const afterFailure = readCpuProfileCapture().frames[2];
  assert.equal(afterFailure.sections['Main view render inclusive'].calls, 2);
  assert.equal(afterFailure.sections['Main view render'].inclusiveMs, 3, 'Exception cleanup must restore stacks');
  const beforeAsync = readCpuProfileCapture().events.length;
  await Promise.resolve();
  renderer.compute(null as never);
  const submitted = readCpuProfileCapture().events.slice(beforeAsync).find(event => event.name === 'Compute submit CPU');
  assert(submitted && submitted.elapsedMs === 2 && submitted.frameId === null);
  console.log('Renderer CPU profiler: water/post boundaries, nested shadows, draw counts and exception cleanup passed.');
} finally {
  uninstall();
  assert.equal(renderer.render, originalRender);
  assert.equal(renderer.renderObject, originalRenderObject);
  setCpuFrameProfilerActive(false);
  Object.defineProperty(globalThis, 'performance', { configurable: true, value: originalPerformance });
}
