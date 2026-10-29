import * as THREE from 'three/webgpu';
import { VFXParticleSystem } from 'core-vfx';
import { getRendererBackendName } from '@/features/graphic/renderer/rendererCapabilities';

/** Particle teardown must not invalidate sprites retained by the resident Canvas. */
export async function testVfxSpriteLifecycle(forceWebGL = false) {
  const renderer = new THREE.WebGPURenderer({ forceWebGL, antialias: false });
  renderer.setSize(64, 64);
  await renderer.init();
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 20);
  camera.position.z = 3;
  const material = new THREE.SpriteNodeMaterial({ color: '#ff0000' });
  const retained = new THREE.Sprite(material);
  scene.add(retained);
  const output = new THREE.RenderTarget(64, 64);
  const device = (renderer.backend as unknown as { device?: GPUDevice }).device;
  const errors: string[] = [];
  const onError = (event: GPUUncapturedErrorEvent) => errors.push(event.error.message);
  device?.addEventListener('uncapturederror', onError);
  const samples: number[][] = [];
  try {
    renderer.setRenderTarget(output);
    renderer.render(scene, camera);
    for (let cycle = 0; cycle < 3; cycle++) {
      const particles = new VFXParticleSystem(renderer, { maxParticles: 4, autoStart: false });
      particles.dispose();
      device?.pushErrorScope('validation');
      renderer.render(scene, camera);
      const pixels = await renderer.readRenderTargetPixelsAsync(output, 32, 32, 1, 1);
      const validation = await device?.popErrorScope();
      if (validation) errors.push(validation.message);
      samples.push(Array.from(pixels));
      if (errors.length) throw new Error(`Particle teardown invalidated retained sprite: ${errors.join('\n')}`);
      if (!(pixels[0] > 200 && pixels[1] < 20 && pixels[2] < 20)) {
        throw new Error(`Retained sprite disappeared after particle teardown: ${Array.from(pixels)}`);
      }
    }
    // Caller-provided mesh geometry remains caller-owned.
    const geometry = new THREE.BoxGeometry();
    let disposed = false;
    geometry.addEventListener('dispose', () => { disposed = true; });
    const meshParticles = new VFXParticleSystem(renderer, { maxParticles: 4, geometry, autoStart: false });
    meshParticles.dispose();
    if (disposed) throw new Error('Particle teardown disposed caller-owned mesh geometry');
    geometry.dispose();
    return { backend: getRendererBackendName(renderer), cycles: samples.length, samples, errors };
  } finally {
    device?.removeEventListener('uncapturederror', onError);
    renderer.setRenderTarget(null);
    output.dispose(); material.dispose(); renderer.dispose();
  }
}
