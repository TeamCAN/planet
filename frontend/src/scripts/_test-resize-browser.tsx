import { createElement, Fragment, useLayoutEffect } from 'react';
import { createRoot, useThree, type RootState } from '@react-three/fiber';
import * as THREE from 'three/webgpu';
import GraphicsRuntimeBridge from '../features/graphic/settings/GraphicsRuntimeBridge';
import { useGraphicsRuntime, type GraphicsRuntime } from '../features/graphic/settings/GraphicsRuntimeContext';
import { useGraphicsSettingsStore } from '../features/graphic/settings/useGraphicsSettingsStore';
import { GpuPreparationRegisterContext, type GpuPreparationTask } from '../features/graphic/gpuPreparation/GpuPreparationRegistry';
import PostProcessingManager from '../features/graphic/postprocessing/PostProcessingManager';
import { CSMProvider } from '../features/shadow/CSMProvider';
import { getRendererBackendName } from '../features/graphic/renderer/rendererCapabilities';

const wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
function check(value: unknown, message: string): asserts value { if (!value) throw new Error(message); }

export async function testResizeBrowser(forceWebGL: boolean) {
  const settings = useGraphicsSettingsStore.getState();
  settings.selectPreset('medium'); settings.applyDraft();
  const canvas = document.createElement('canvas'); document.body.replaceChildren(canvas);
  const renderer = new THREE.WebGPURenderer({ canvas, forceWebGL }); await renderer.init();
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1, .1, 100);
  camera.position.z = 5;
  const geometry = new THREE.BoxGeometry(), material = new THREE.MeshStandardNodeMaterial();
  const mesh = new THREE.Mesh(geometry, material); mesh.castShadow = mesh.receiveShadow = true;
  scene.add(mesh);
  const root = createRoot(canvas);
  await root.configure({ gl: renderer, scene, camera, dpr: 1, shadows: true, frameloop: 'never',
    size: { width: 320, height: 240, top: 0, left: 0 } });
  let state: RootState | undefined, runtime: GraphicsRuntime | undefined;
  const tasks = new Set<Omit<GpuPreparationTask, 'id'>>();
  let registrations = 0;
  const register = (task: Omit<GpuPreparationTask, 'id'>) => {
    registrations++; tasks.add(task); return () => { tasks.delete(task); };
  };
  function Probe() {
    const currentState = useThree(), currentRuntime = useGraphicsRuntime();
    useLayoutEffect(() => { state = currentState; runtime = currentRuntime; });
    return null;
  }
  root.render(createElement(GpuPreparationRegisterContext.Provider, { value: register },
    createElement(GraphicsRuntimeBridge, { children: createElement(Fragment, null,
      createElement(PostProcessingManager, { celestialEffectsActive: false }),
      createElement(CSMProvider), createElement(Probe)) })));
  try {
    for (let i = 0; i < 200 && !runtime; i++) await wait(10);
    check(state && runtime, 'Graphics runtime did not mount');
    for (const task of tasks) await task.prepare?.();
    state.advance(0); state.advance(.016);
    await wait(50);
    const run = runtime.run, values = runtime.effective.values;
    const light = scene.children.find(object => object instanceof THREE.DirectionalLight);
    check(light, 'Shadow light missing');
    const initialRegistrations = registrations;
    const samples: number[] = [];
    for (const [width, height] of [[400, 280], [480, 320], [320, 240], [640, 360], [360, 640]]) {
      const start = performance.now();
      state.setSize(width!, height!);
      for (let i = 0; i < 200 && runtime.effective.waterSize[0] !== (forceWebGL ? 1 : width! / 2); i++) await wait(10);
      // WebGL disables water depth; still wait for the React size commit.
      await wait(20);
      check(runtime.run === run, 'Resize replaced the GPU validation session');
      check(runtime.effective.values === values, 'Resize replaced shader/shadow settings');
      check(scene.children.includes(light), 'Resize recreated the shadow light');
      check(registrations === initialRegistrations, 'Resize requeued GPU pipeline preparation');
      if (!forceWebGL) check(runtime.effective.waterSize[1] === height! / 2, 'Water target height did not follow viewport');
      state.advance(performance.now() / 1000);
      await (renderer.backend as unknown as { device?: { queue: { onSubmittedWorkDone: () => Promise<void> } } }).device?.queue.onSubmittedWorkDone();
      samples.push(performance.now() - start);
    }
    settings.selectPreset('low'); useGraphicsSettingsStore.getState().applyDraft();
    for (let i = 0; i < 200 && runtime.run === run; i++) await wait(10);
    check(runtime.run !== run, 'Applying a graphics preset must start a new validation session');
    check(!scene.children.includes(light), 'Applying a graphics preset must update shadows');
    check(registrations > initialRegistrations, 'Applying a graphics preset must prepare its pipeline');
    return { backend: getRendererBackendName(renderer), resizeMs: samples, resizePreparationRegistrations: 0,
      passed: ['stable GPU validation session', 'stable shader settings', 'persistent shadow light',
        'no pipeline preparation on resize', 'viewport water dimensions', 'preset changes still rebuild resources'] };
  } finally {
    root.unmount(); await wait(600); geometry.dispose(); material.dispose(); renderer.dispose();
  }
}
