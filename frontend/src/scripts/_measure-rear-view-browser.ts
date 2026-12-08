import * as THREE from 'three/webgpu';
import { RearViewPass } from '../features/camera/rearView/RearViewPass';
import { updateRearViewCamera } from '../features/camera/rearView/rearViewCamera';
import { createDefaultRearViewSettings } from '../features/accounts/settings/constants';
import { createScenePasses } from '../features/graphic/postprocessing/scenePasses';
import { getRendererBackendName } from '../features/graphic/renderer/rendererCapabilities';
import { GraphicsCSMShadowNode } from '../features/shadow/GraphicsCSMShadowNode';
import { WaterNodeMaterial } from '../features/graphic/materials/WaterMaterial';

function stats(values: number[]) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return { mean: values.reduce((sum, value) => sum + value, 0) / values.length,
    median: sorted[Math.floor(sorted.length / 2)], p95: sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * .95))] };
}

/** Fixed workload; CPU submission and GPU timestamps exclude readback/wait time. This is not a gameplay FPS benchmark. */
export async function measureRearViewBrowser(forceWebGL: boolean) {
  const renderer = new THREE.WebGPURenderer({ forceWebGL, trackTimestamp: true, antialias: false });
  await renderer.init(); renderer.setSize(960, 540); renderer.setPixelRatio(1); renderer.info.autoReset = false;
  const backend = getRendererBackendName(renderer);
  const device = (renderer.backend as unknown as { device?: GPUDevice; trackTimestamp?: boolean }).device;
  const info = (device as unknown as { adapterInfo?: GPUAdapterInfo } | undefined)?.adapterInfo;
  const errors: string[] = [];
  const onError = (event: GPUUncapturedErrorEvent) => errors.push(event.error.message);
  device?.addEventListener('uncapturederror', onError);
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#29313b');
  const camera = new THREE.PerspectiveCamera(75, 960 / 540, .1, 400);
  camera.position.set(0, 503, 8); camera.lookAt(0, 501, 0); camera.updateMatrixWorld();
  const geometry = new THREE.BoxGeometry(1, 2, 1), groundGeometry = new THREE.PlaneGeometry(80, 80);
  const material = new THREE.MeshStandardNodeMaterial({ color: '#a48553', roughness: .9 });
  for (let index = 0; index < 256; index++) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set((index % 16 - 7.5) * 2.5, 500, (Math.floor(index / 16) - 7.5) * 3);
    mesh.castShadow = true; mesh.receiveShadow = true; scene.add(mesh);
  }
  const ground = new THREE.Mesh(groundGeometry, material); ground.rotation.x = -Math.PI / 2; ground.position.y = 499;
  ground.receiveShadow = true; scene.add(ground, new THREE.AmbientLight(0xffffff, 1.5));
  const light = new THREE.DirectionalLight(0xffffff, 2); light.position.set(15, 530, 10); light.target.position.set(0, 500, 0);
  light.castShadow = true; light.shadow.mapSize.set(512, 512); light.shadow.camera.far = 100;
  light.shadow.camera.left = light.shadow.camera.bottom = -40; light.shadow.camera.right = light.shadow.camera.top = 40;
  light.shadow.camera.updateProjectionMatrix(); scene.add(light, light.target);
  const csm = backend === 'webgpu' ? new GraphicsCSMShadowNode(light, {
    enabled: true, cascades: 1, mapSizes: [512, 512, 512], maxDistance: 70,
  }) : null;
  if (csm) (light.shadow as unknown as { shadowNode: GraphicsCSMShadowNode }).shadowNode = csm;
  const waterDepth = new THREE.RenderTarget(32, 32, { depthTexture: new THREE.DepthTexture(32, 32) });
  renderer.setRenderTarget(waterDepth); renderer.render(scene, camera);
  const waterMaterial = new WaterNodeMaterial(waterDepth.depthTexture!, true);
  waterMaterial.uniforms.uResolution.value.set(32, 32); waterMaterial.uniforms.uDepthEnabled.value = 1;
  const water = new THREE.Mesh(groundGeometry, waterMaterial); water.rotation.x = -Math.PI / 2; water.position.set(0, 499.1, 20); scene.add(water);
  const pass = new RearViewPass(); updateRearViewCamera(pass.camera, camera, new THREE.Vector3(0, 500, 0), new THREE.Vector3(0, 1, 0));
  const scenePasses = createScenePasses(scene, camera, true);
  const post = new THREE.PostProcessing(renderer, scenePasses.scenePass.getTextureNode());
  const output = new THREE.RenderTarget(960, 540);
  const timings = { off: { cpu: [] as number[], gpu: [] as number[], draws: [] as number[], rearUpdates: 0 },
    on: { cpu: [] as number[], gpu: [] as number[], draws: [] as number[], rearUpdates: 0 } };
  let current = timings.off;
  const render = renderer.render.bind(renderer);
  renderer.render = (value, view) => { if (view.name === 'RearViewCamera') current.rearUpdates++; render(value, view); };
  const settings = createDefaultRearViewSettings();
  const timestampAvailable = (renderer.backend as unknown as { trackTimestamp: boolean }).trackTimestamp;
  async function sample(enabled: boolean, index: number) {
    // Advance Three's node-frame cache as the real animation loop does. Back-to-back readbacks
    // can otherwise reuse the main pass while the mirror still submits new work.
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    renderer.info.reset();
    light.shadow.autoUpdate = false; light.shadow.needsUpdate = true;
    csm?.setShadowUpdatesActive(true);
    renderer.setRenderTarget(output);
    const start = performance.now();
    post.render();
    if (renderer.info.render.drawCalls < 2) throw new Error('Benchmark main scene was not refreshed');
    pass.render(renderer, scene, index * 17, { aimBlend: 0, rearHitUntil: 0, settings: { ...settings, enabled } });
    const cpu = performance.now() - start, draws = renderer.info.render.drawCalls;
    // Finish the submitted frame before resolving query results, outside the CPU timing interval.
    await renderer.readRenderTargetPixelsAsync(output, 0, 0, 1, 1);
    const gpu = timestampAvailable ? await renderer.resolveTimestampsAsync('render') : undefined;
    return { cpu, draws, gpu };
  }
  try {
    for (const enabled of [false, true]) {
      pass.invalidate();
      for (let index = 0; index < 12; index++) await sample(enabled, index);
    }
    timings.off.rearUpdates = timings.on.rearUpdates = 0;
    for (let block = 0; block < 4; block++) {
      const enabled = block % 2 === 1; current = enabled ? timings.on : timings.off; pass.invalidate();
      for (let index = 0; index < 30; index++) {
        const result = await sample(enabled, index);
        current.cpu.push(result.cpu); current.draws.push(result.draws);
        if (result.gpu !== undefined && Number.isFinite(result.gpu)) current.gpu.push(result.gpu);
      }
    }
    if (errors.length) throw new Error(errors.join('\n'));
    if (timings.off.rearUpdates !== 0 || timings.on.rearUpdates !== 20) throw new Error('Unexpected rear update cadence');
    if (waterMaterial.uniforms.uDepthEnabled.value !== 1) throw new Error('Rear rendering leaked water depth state');
    const summarize = (value: typeof timings.off) => ({ cpuSubmitMs: stats(value.cpu), gpuMs: stats(value.gpu), drawCalls: stats(value.draws), rearUpdates: value.rearUpdates });
    const off = summarize(timings.off), on = summarize(timings.on);
    return { backend, adapter: info ? { vendor: info.vendor, architecture: info.architecture, device: info.device, description: info.description } : null,
      fixture: { resolution: [960, 540], boxes: 256, shadowMap: 512, csmCascades: csm ? 1 : 0, water: true, mainMrt: true,
        samplesPerMode: 60, warmupPerMode: 12, simulatedFrameIntervalMs: 17, actualGameplay: false },
      off, on, deltaMedianCpuMs: on.cpuSubmitMs!.median - off.cpuSubmitMs!.median,
      deltaMedianGpuMs: on.gpuMs && off.gpuMs ? on.gpuMs.median - off.gpuMs.median : null,
      deltaMeanCpuMs: on.cpuSubmitMs!.mean - off.cpuSubmitMs!.mean,
      deltaMeanGpuMs: on.gpuMs && off.gpuMs ? on.gpuMs.mean - off.gpuMs.mean : null };
  } finally {
    renderer.render = render; renderer.setRenderTarget(null); post.dispose(); scenePasses.retire(); pass.dispose();
    csm?.dispose(); light.shadow.dispose(); light.dispose(); waterDepth.dispose(); waterMaterial.dispose();
    geometry.dispose(); groundGeometry.dispose(); material.dispose(); output.dispose();
    device?.removeEventListener('uncapturederror', onError); renderer.dispose();
  }
}
