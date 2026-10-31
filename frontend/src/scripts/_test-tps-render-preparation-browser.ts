import * as THREE from 'three/webgpu';
import { createInvulnerabilityBlinkShader } from '../features/graphic/shader/tsl/invulnerabilityBlinkShader';
import { createDissolveUniforms, injectDissolveShader } from '../features/graphic/modifiers/injectDissolveShader';
import { createDissolveShader } from '../features/graphic/shader/tsl/dissolveShader';
import { addNodeMaterialEmissive } from '../features/graphic/materials/nodeMaterialUtils';
import { getRendererBackendName } from '../features/graphic/renderer/rendererCapabilities';

export async function testTpsRenderPreparation(forceWebGL: boolean) {
  const assert = (condition: unknown, message: string) => { if (!condition) throw new Error(message); };
  const renderer = new THREE.WebGPURenderer({ forceWebGL, antialias: false });
  renderer.setSize(128, 64); renderer.setPixelRatio(1);
  await renderer.init();
  const backend = getRendererBackendName(renderer);
  assert(forceWebGL || backend === 'webgpu', 'WebGPU verification must not silently fall back');
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0);
  scene.add(new THREE.AmbientLight(0xffffff, 2));
  const camera = new THREE.OrthographicCamera(-2, 2, 1, -1, .1, 10);
  camera.position.z = 3;
  const geometry = new THREE.PlaneGeometry(1.5, 1.5);
  const materials = [new THREE.MeshStandardNodeMaterial({ color: '#00ff00' }), new THREE.MeshStandardNodeMaterial({ color: '#ff0000' })];
  const uniforms = [createDissolveUniforms({ progress: -1 }), createDissolveUniforms({ progress: 2 })];
  materials.forEach((material, index) => {
    injectDissolveShader(material, uniforms[index]);
    const mesh = new THREE.Mesh(geometry, material); mesh.position.x = index === 0 ? -1 : 1; scene.add(mesh);
  });
  const target = new THREE.RenderTarget(128, 64);
  const pixel = async (x: number) => Array.from(await renderer.readRenderTargetPixelsAsync(target, x, 32, 1, 1));
  const timings: number[] = [];
  const render = async () => {
    const start = performance.now();
    renderer.setRenderTarget(target); renderer.render(scene, camera);
    timings.push(performance.now() - start);
    return [await pixel(32), await pixel(96)];
  };
  try {
    let [left, right] = await render();
    assert(left[1] > 50 && right.slice(0, 3).every(value => value < 5), 'only first player should be visible');
    uniforms[0].uProgress.value = 2; uniforms[1].uProgress.value = -1;
    [left, right] = await render();
    assert(left.slice(0, 3).every(value => value < 5) && right[0] > 50, 'reveal uniforms must remain independent after compilation');
    for (let iteration = 0; iteration < 5; iteration++) await render();
    const blink = createInvulnerabilityBlinkShader({ baseColor: '#00aa00', materialState: true });
    materials.forEach((material, index) => {
      material.colorNode = blink.colorNode;
      material.userData.blink = { time: 0, enabled: index === 0 ? 1 : 0, immune: 0 };
      material.needsUpdate = true;
      uniforms[index].uProgress.value = -1;
    });
    [left, right] = await render();
    assert(left[0] > right[0] + 30, 'shared blink graph must read independent material state');
    materials[0].userData.blink.enabled = 0;
    materials[1].userData.blink.enabled = 1;
    [left, right] = await render();
    assert(right[0] > left[0] + 30, 'blink state swap must remain independent after compile');
    delete materials[0].userData.blink;
    const originalError = console.error, missingStateErrors: unknown[] = [];
    console.error = (...args) => { missingStateErrors.push(args); originalError(...args); };
    try { await render(); } finally { console.error = originalError; }
    assert(missingStateErrors.length === 0, 'preparation/override materials without blink state must use neutral values');

    const colored = createInvulnerabilityBlinkShader({ baseColor: '#ffffff', materialState: true, useMaterialColor: true });
    materials.forEach(material => {
      material.colorNode = colored.colorNode;
      material.userData.blink = { enabled: 0, hitFlash: 0 };
      material.needsUpdate = true;
    });
    [left, right] = await render();
    assert(left[1] > left[0] + 30 && right[0] > right[1] + 30, 'shared graph must retain individual material colors');
    const backendApi = renderer.backend as unknown as { createRenderPipeline: (...args: unknown[]) => unknown };
    const originalPipeline = backendApi.createRenderPipeline;
    let colorPipelines = 0;
    backendApi.createRenderPipeline = function (...args) { colorPipelines++; return originalPipeline.apply(this, args); };
    try {
      materials[0].color.set('#ff0000'); materials[1].color.set('#00ff00');
      [left, right] = await render();
      assert(left[0] > left[1] + 30 && right[1] > right[0] + 30, 'new character colors must update through uniforms');
      assert(colorPipelines === 0, 'character color changes must not compile new pipelines');
    } finally { backendApi.createRenderPipeline = originalPipeline; }

    const graphBuildMs: Record<string, number[]> = { previous: [], shared: [] };
    for (let block = 0; block < 12; block++) {
      for (const mode of block % 2 ? ['shared', 'previous'] : ['previous', 'shared']) {
        const batch: THREE.MeshStandardNodeMaterial[] = [];
        const start = performance.now();
        for (let player = 0; player < 25; player++) {
          const state = createDissolveUniforms();
          for (let part = 0; part < 5; part++) {
            const material = new THREE.MeshStandardNodeMaterial(); batch.push(material);
            if (mode === 'shared') injectDissolveShader(material, state);
            else {
              const shader = createDissolveShader(state);
              material.maskNode = shader.visibleNode;
              addNodeMaterialEmissive(material, shader.edgeLightNode);
              material.needsUpdate = true;
            }
          }
        }
        if (block > 1) graphBuildMs[mode].push(performance.now() - start);
        batch.forEach(material => material.dispose());
      }
    }
    const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
    return { backend, fixture: { actualGameplay: false, viewport: [128, 64], playersPerBuildBatch: 25, materialsPerPlayer: 5, measuredBatches: 10 },
      passed: ['shader compile and render', 'independent per-player dissolve uniforms', 'uniform updates after compile', 'shared blink graph with independent material states', 'missing material state uses neutral values', 'character colors use uniforms without new pipelines'],
      firstCpuSubmitMs: timings[0], warmMedianCpuSubmitMs: median(timings.slice(1)),
      graphBuildMedianMs: { previous: median(graphBuildMs.previous), shared: median(graphBuildMs.shared) } };
  } finally {
    renderer.setRenderTarget(null); target.dispose(); geometry.dispose(); materials.forEach(material => material.dispose()); renderer.dispose();
  }
}
