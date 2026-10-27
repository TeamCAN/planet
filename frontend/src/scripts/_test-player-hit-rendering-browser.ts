import * as THREE from 'three/webgpu';
import { createInvulnerabilityBlinkShader } from '../features/graphic/shader/tsl/invulnerabilityBlinkShader';
import { createDissolveUniforms, injectDissolveShader } from '../features/graphic/modifiers/injectDissolveShader';
import { getRendererBackendName } from '../features/graphic/renderer/rendererCapabilities';

export async function testPlayerHitRendering(forceWebGL: boolean) {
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

    materials.forEach(material => {
      material.userData.blink = { time: 0, enabled: 0, immune: 0, hitFlash: 0 };
      material.emissiveNode = blink.hitEmissiveNode;
      material.needsUpdate = true;
    });
    const baseline = await render();
    materials[0].userData.blink.hitFlash = 1;
    [left, right] = await render();
    assert(left[0] > baseline[0][0] + 30, 'hit must brighten the affected player');
    assert(right.every((value, index) => Math.abs(value - baseline[1][index]) < 3), 'shared shader must not flash the other player');
    materials[0].userData.blink.hitFlash = 0;
    materials[1].userData.blink.hitFlash = 1;
    [left, right] = await render();
    assert(right[0] > left[0] + 30, 'hit state must swap independently without shader rebuild');
    materials[1].userData.blink.hitFlash = 0;
    const restored = await render();
    assert(restored.every((pixel, index) => pixel.every((value, channel) => Math.abs(value - baseline[index][channel]) < 3)), 'ending hit must restore exact base colors');
    materials[0].userData.blink.enabled = 1;
    materials[0].userData.blink.hitFlash = 0.7;
    await render();
    uniforms[0].uProgress.value = 2;
    [left] = await render();
    assert(left.slice(0, 3).every(value => value < 5), 'dissolve must hide flashing player');
    return { backend, actualGameplay: false, fixture: 'shared production shader and dissolve GPU pixels',
      passed: ['per-player flash isolation', 'state swap after shader compile', 'base color restoration',
        'spawn blink and hit composition', 'dissolve hides hit flash', 'missing state fallback'] };
  } finally {
    renderer.setRenderTarget(null); target.dispose(); geometry.dispose(); materials.forEach(material => material.dispose()); renderer.dispose();
  }
}
