import { BoxGeometry, HalfFloatType, Mesh, OrthographicCamera, RenderTarget, Scene } from 'three';
import { MeshBasicNodeMaterial, WebGPURenderer } from 'three/webgpu';
import { float, mrt, output, vec3, vec4 } from 'three/tsl';
import { CLOUD_MASK_OUTPUT, createCloudMaskMRT } from '@/features/cloud/cloudMask';
import { createCloudShader } from '@/features/graphic/shader/tsl/cloudShader';
import { createCloudLayerShader } from '@/features/graphic/shader/tsl/cloudLayerShader';
import { createCloudTransitionShader } from '@/features/graphic/shader/tsl/cloudTransitionShader';

// Invoked in a real browser by scripts/test-cloud-mask-webgpu.mjs.
export async function testCloudMaskWebGPU() {
  const renderer = new WebGPURenderer({ antialias: false });
  await renderer.init();
  renderer.setSize(16, 16);
  const device = (renderer.backend as unknown as { device: GPUDevice }).device;
  if (!device) throw new Error('WebGPU backend required');
  const modules: GPUShaderModule[] = [];
  const sources: string[] = [];
  const createShaderModule = device.createShaderModule.bind(device);
  device.createShaderModule = descriptor => {
    const module = createShaderModule(descriptor);
    modules.push(module);
    sources.push(descriptor.code);
    return module;
  };
  const scene = new Scene();
  const camera = new OrthographicCamera(-1, 1, 1, -1, .1, 10);
  camera.position.z = 2;
  camera.updateMatrixWorld();
  const geometry = new BoxGeometry(1, 1, 1);
  const auxiliary = new RenderTarget(16, 16, { type: HalfFloatType });
  const main = new RenderTarget(16, 16, { type: HalfFloatType, count: 2 });
  main.textures[0].name = 'output';
  main.textures[1].name = CLOUD_MASK_OUTPUT;
  const errorsSince = async (start: number) => (await Promise.all(
    modules.slice(start).map(module => module.getCompilationInfo()),
  )).flatMap(info => info.messages.filter(message => message.type === 'error').map(message => message.message));
  const results: string[] = [];
  try {
    // Prove this browser reproduces the original failure, rather than merely
    // testing a platform that silently accepts an empty output structure.
    const broken = new MeshBasicNodeMaterial({ colorNode: vec3(1), opacityNode: float(.6) });
    broken.mrtNode = mrt({ [CLOUD_MASK_OUTPUT]: vec4(.6, 0, 0, 1) });
    const mesh = new Mesh(geometry, broken);
    scene.add(mesh);
    scene.updateMatrixWorld();
    renderer.setRenderTarget(auxiliary);
    const control = new MeshBasicNodeMaterial({ colorNode: vec3(.2, .4, .8) });
    mesh.material = control;
    renderer.render(scene, camera);
    const controlPixel = await renderer.readRenderTargetPixelsAsync(auxiliary, 8, 8, 1, 1);
    if (!controlPixel.some(value => value !== 0)) throw new Error('Control material output was lost');
    mesh.material = broken;
    control.dispose();
    device.pushErrorScope('validation');
    await renderer.compileAsync(scene, camera);
    await device.popErrorScope();
    const baselineErrors = await errorsSince(0);
    if (!baselineErrors.some(message => /at least one member/.test(message))) {
      throw new Error(`Original failure was not reproduced: ${baselineErrors.join('; ')}`);
    }
    results.push('Original cloud-mask-only MRT reproduced empty OutputType shader error');
    broken.dispose();

    const shaders = [
      { colorNode: vec3(.2, .4, .8), opacityNode: float(.6) },
      createCloudShader(0, .28, .018),
      createCloudLayerShader(0, .28, false),
      createCloudTransitionShader(),
    ];
    for (const [index, shader] of shaders.entries()) {
      const material = new MeshBasicNodeMaterial({ colorNode: shader.colorNode, opacityNode: shader.opacityNode });
      material.mrtNode = createCloudMaskMRT(shader.opacityNode);
      mesh.material = material;
      for (const target of [auxiliary, main, auxiliary, null]) {
        const start = modules.length;
        renderer.setRenderTarget(target);
        renderer.setMRT(target === main ? mrt({ output, [CLOUD_MASK_OUTPUT]: vec4(0) }) : null);
        device.pushErrorScope('validation');
        await renderer.compileAsync(scene, camera);
        await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
        renderer.render(scene, camera);
        await device.queue.onSubmittedWorkDone();
        const validation = await device.popErrorScope();
        const errors = await errorsSince(start);
        if (validation || errors.length) throw new Error(`Shader ${index}: ${validation?.message ?? errors.join('; ')}`);
        if (index === 0 && target) {
          const pixels = await renderer.readRenderTargetPixelsAsync(target, 8, 8, 1, 1);
          if (!pixels.some(value => value !== 0)) throw new Error(`Cloud color output was lost (${target === main ? 'scene MRT' : 'auxiliary'}): ${sources.slice(start).join('\n')}`);
          if (target === main) {
            const mask = await renderer.readRenderTargetPixelsAsync(target, 8, 8, 1, 1, 1);
            if (mask[0] === 0) throw new Error('Cloud mask output was lost');
          }
        }
      }
      material.dispose();
      results.push(`Shader ${index}: auxiliary → scene MRT → auxiliary → canvas compiled and rendered`);
    }
    return results;
  } finally {
    device.createShaderModule = createShaderModule;
    geometry.dispose(); auxiliary.dispose(); main.dispose(); renderer.dispose();
  }
}
