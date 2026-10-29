import { createScenePasses } from '../features/graphic/postprocessing/scenePasses';
import TerrainColliderStreamer from '../features/planet/snow/rendering/TerrainColliderStreamer';
import { sound } from '../features/audio/sound';
import { installRendererCpuProfiler } from '../global/utils/rendererCpuProfiler';
import { AmbientLight, BufferAttribute, BufferGeometry, DepthTexture, Matrix4, Mesh, PerspectiveCamera, PlaneGeometry, RenderTarget, Scene, Vector3, Group, AudioListener } from 'three';
import { MeshBasicNodeMaterial, NodeMaterial, QuadMesh, PostProcessing, WebGPURenderer } from 'three/webgpu';
import { texture, float } from 'three/tsl';
import { createCloudMaskMRT } from '../features/cloud/cloudMask';
import { WebGpuSnowDepthBackend } from '../features/planet/snow/depth/WebGpuSnowDepthBackend';
import { WebGlSnowDepthBackend } from '../features/planet/snow/depth/WebGlSnowDepthBackend';
import { SnowChunkStore } from '../features/planet/snow/depth/SnowChunkStore';
import { ProjectedLabels, ProjectedLabel } from '../global/components/ProjectedLabels';
import { VFXParticleSystem } from 'core-vfx';
import { WaterNodeMaterial } from '../features/graphic/materials/WaterMaterial';
import { WaterPassVisibility } from '../features/planet/waterPassVisibility';
import { WaterDepthCache } from '../features/planet/waterDepthCache';
import { prepareVfxDormancy, updateDormantVfx } from '../features/graphic/effects/vfxDormancy';
import { IcePlateRuntimeWorker } from '../features/planet/ice/icePlateRuntimeWorker';
import { buildIcePlateGeometry } from '../features/planet/ice/icePlateGeometry';
import { BIOME_WEIGHTS_ATTRIBUTE } from '../features/biome';
import { createElement, useEffect } from 'react';
import { createRoot, extend, useThree } from '@react-three/fiber';
import { Physics, useRapier } from '@react-three/rapier';
import type { World as PhysicsWorld } from '@dimforge/rapier3d-compat';
import { isColliderWorldReady, setColliderReadiness } from '../global/utils/colliderReadiness';
import { setCpuFrameProfilerActive, readCpuProfileCapture } from '../global/utils/cpuFrameProfiler';
import { Manager } from 'socket.io-client';

function PhysicsProbe({ report }: { report: (world: PhysicsWorld, advance: (time: number) => void, rapier: ReturnType<typeof useRapier>['rapier']) => void }) {
  const { world, rapier } = useRapier();
  const advance = useThree(state => state.advance);
  useEffect(() => { report(world, advance, rapier); }, [world, rapier, advance, report]);
  return null;
}

function check(value: unknown, message: string): asserts value { if (!value) throw new Error(message); }

export async function testRuntimeCpuBrowser() {
  const results: string[] = [];
  const adapters: Record<string, string>[] = [];
  const manager = new Manager('http://127.0.0.1:1', { autoConnect: false });
  const socket = manager.socket('/');
  let received = 0;
  socket.on('runtime-cpu-regression', (value: number) => { received = value; });
  setCpuFrameProfilerActive(true);
  try {
    (socket as unknown as { emitEvent(args: unknown[]): void }).emitEvent(['runtime-cpu-regression', 7]);
    check(received === 7, 'Socket.IO browser dispatch must preserve event arguments');
    check(readCpuProfileCapture().events.some(event => event.name === 'Socket dispatch'), 'Socket.IO browser dispatch must retain profiling');
    results.push('Socket.IO: browser dependency imports, event dispatch and profiling passed');
  } finally { setCpuFrameProfilerActive(false); socket.disconnect(); }
  for (const backend of ['webgpu', 'webgl'] as const) {
    const renderer = new WebGPURenderer({ forceWebGL: backend === 'webgl', antialias: false });
    await renderer.init();
    renderer.setSize(32, 32);
    const device = (renderer.backend as unknown as { device?: GPUDevice }).device;
    const info = (device as unknown as { adapterInfo?: GPUAdapterInfo } | undefined)?.adapterInfo;
    if (info) adapters.push({ vendor: info.vendor, architecture: info.architecture, device: info.device, description: info.description });
    if (backend === 'webgpu') check(device, 'WebGPU fallback cannot validate WebGPU');
    const errors: string[] = [];
    const onError = (event: GPUUncapturedErrorEvent) => errors.push(event.error.message);
    device?.addEventListener('uncapturederror', onError);
    const target = new RenderTarget(32, 32);
    const depth = new RenderTarget(32, 32, { depthBuffer: true, depthTexture: new DepthTexture(32, 32) });
    const camera = new PerspectiveCamera(60, 1, 0.1, 100); camera.position.z = 5; camera.updateMatrixWorld();
    const geometry = new PlaneGeometry(4, 4);
    const material = new WaterNodeMaterial(depth.depthTexture!, true, false, 0.98);
    material.uniforms.uResolution.value.set(32, 32);
    material.uniforms.uPlanetCenter.value.set(0, -500, 0);
    const terrainMaterial = new MeshBasicNodeMaterial({ color: '#385675' });
    const scene = new Scene(), depthScene = new Scene();
    const water = new Mesh(geometry, material), terrain = new Mesh(geometry, terrainMaterial);
    terrain.position.z = -0.5; depthScene.add(terrain);
    scene.add(new AmbientLight(0xffffff, 2), water);
    const system = new VFXParticleSystem(renderer, { maxParticles: 16, lifetime: [0.02, 0.04], size: 0.25, colorStart: ['#ffffff'] });
    prepareVfxDormancy(system);
    try {
      renderer.setRenderTarget(depth); renderer.render(depthScene, camera);
      const cache = new WaterDepthCache();
      cache.remember(camera, new Matrix4(), [geometry]);
      check(cache.matches(camera, new Matrix4(), [geometry]), 'Static water depth must be reusable');
      renderer.setRenderTarget(target); renderer.render(scene, camera);
      const pixel = await renderer.readRenderTargetPixelsAsync(target, 16, 16, 1, 1);
      check(pixel.some(value => value > 0), `${backend}: water shader produced no pixels`);
      const visibility = new WaterPassVisibility();
      check(visibility.contributes(camera, water.matrixWorld, [geometry]), 'Visible water must retain depth pass');
      water.position.x = 1000; scene.updateMatrixWorld(true);
      check(!visibility.contributes(camera, water.matrixWorld, [geometry]), 'Offscreen water must skip depth pass');
      water.position.x = 0;
      await system.init();
      let updates = 0;
      const update = system.update.bind(system);
      system.update = delta => { updates++; return update(delta); };
      await updateDormantVfx(system, 0.02);
      check(updates === 0, 'Cold VFX must stay dormant');
      system.spawn(0, 0, 0, 8);
      scene.add(system.renderObject);
      for (let i = 0; i < 12; i++) {
        await updateDormantVfx(system, 0.02);
        renderer.render(scene, camera);
      }
      const sleeping = updates;
      for (let i = 0; i < 10; i++) await updateDormantVfx(system, 0.02);
      check(updates === sleeping && updates > 0, 'Expired VFX must stop CPU/GPU updates');
      system.spawn(0, 0, 0, 4);
      await updateDormantVfx(system, 0.02);
      check(updates === sleeping + 1, 'VFX must wake immediately');
      await renderer.readRenderTargetPixelsAsync(target, 16, 16, 1, 1);
      check(errors.length === 0, errors.join('\n'));
      results.push(`${backend}: water depth/render/cache/offscreen and VFX sleep/wake passed`);
      const cloudMaterial = new MeshBasicNodeMaterial({ color: '#aaccdd', transparent: true, opacity: 0.4 });
      cloudMaterial.mrtNode = createCloudMaskMRT(float(0.4));
      const cloud = new Mesh(geometry, cloudMaterial); cloud.position.z = 0.1; scene.add(cloud);
      let previousPixel: number[] | null = null;
      for (let cycle = 0; cycle < 20; cycle++) {
        const enabled = cycle % 2 === 0;
        const passes = createScenePasses(scene, camera, enabled);
        check(Boolean(passes.scenePass.getMRT()) === enabled && Boolean(passes.celestialPass) === enabled, 'Inactive celestial graph must remove its pass and cloud-mask attachment');
        passes.activate(); passes.acquire();
        const post = new PostProcessing(renderer, passes.scenePass.getTextureNode());
        try {
          renderer.setRenderTarget(target); post.render();
          const pixel = Array.from(await renderer.readRenderTargetPixelsAsync(target, 16, 16, 1, 1));
          if (previousPixel) check(pixel.every((value, i) => Math.abs(value - previousPixel![i]) <= 1), 'Removing unused celestial dependencies must preserve main output');
          previousPixel = pixel;
        } finally { post.dispose(); passes.retire(); passes.release(); }
      }
      scene.remove(cloud); cloudMaterial.dispose();
      results.push(`${backend}: celestial pass/MRT pruning with cloud material, pixel equivalence and 20 resource transitions passed`);
      setCpuFrameProfilerActive(true);
      const uninstallCpu = installRendererCpuProfiler(renderer, scene, () => camera);
      const SnowBackend = backend === 'webgpu' ? WebGpuSnowDepthBackend : WebGlSnowDepthBackend;
      const snow = new SnowBackend(renderer, { rtSize: 32, orthoHalfSize: 8, recenterRowsPerFrame: 4 });
      if ('preparation' in snow) await snow.preparation;
      const projection = { center: new Vector3(0, 500, 0), right: new Vector3(1, 0, 0), up: new Vector3(0, 0, 1), viewProjection: new Matrix4().set(1 / 8, 0, 0, 0, 0, 0, 1 / 8, 0, 0, 0, 0, 0, 0, 0, 0, 1) };
      const quad = new QuadMesh();
      const readSnow = async () => {
        const material = new NodeMaterial(); material.fragmentNode = texture(snow.texture);
        quad.material = material; renderer.setRenderTarget(target); quad.render(renderer);
        const bytes = await renderer.readRenderTargetPixelsAsync(target, 0, 0, 32, 32);
        material.dispose();
        const stride = backend === 'webgpu' ? 256 : 128;
        return Array.from({ length: 32 * 128 }, (_, i) => bytes[Math.floor(i / 128) * stride + i % 128]);
      };
      try {
        SnowChunkStore.resetAll(); snow.activate(projection); snow.refresh(projection);
        snow.update();
        const event = { fromWorld: new Vector3(0, 500, -7), toWorld: new Vector3(0, 500, -7), radius: 2, hardness: 0.92 };
        SnowChunkStore.stampPoint(0, 500, -7, 2); snow.stampTrail(event); snow.flush();
        for (let i = 0; i < 40; i++) { snow.update(); renderer.setRenderTarget(target); renderer.render(scene, camera); }
        const concurrent = await readSnow();
        snow.refresh(projection);
        for (let i = 0; i < 40; i++) { snow.update(); renderer.setRenderTarget(target); renderer.render(scene, camera); }
        const reference = await readSnow();
        check(concurrent.every((value, i) => Math.abs(value - reference[i]) <= 1), `${backend}: concurrent brush was overwritten by refresh`);
        check(reference.some((value, i) => i % 4 === 0 && value < 240), `${backend}: snow refresh did not reflect CPU brush`);
        SnowChunkStore.resetAll(); snow.refresh(projection);
        const next = { ...projection, center: new Vector3(1, 500, 0) };
        snow.beginRecenter(projection, next);
        let recentered = false;
        for (let i = 0; i < 40; i++) {
          if (i < 7 && i % 2 === 0) snow.refresh(projection);
          recentered = snow.continueRecenter(); snow.update(); renderer.setRenderTarget(target); renderer.render(scene, camera);
          if (i === 8) check(recentered, `${backend}: repeated refresh must not starve recenter`);
        }
        const restored = await readSnow();
        check(errors.length === 0, `${backend}: ${errors.join("; ")}`);
        check(restored.every((value, i) => i % 4 !== 0 || value >= 254), `${backend}: recenter/refresh did not restore full snow`);
        results.push(`${backend}: budgeted snow refresh, interleaved brush and recenter/refresh passed`);
      } finally {
        check(backend !== 'webgpu' || readCpuProfileCapture().events.some(event => event.name === 'Compute submit CPU'), 'Actual compute submission after await must be profiled');
        uninstallCpu(); setCpuFrameProfilerActive(false); snow.dispose(); SnowChunkStore.resetAll();
      }
    } finally {
      system.dispose(); material.dispose(); terrainMaterial.dispose(); geometry.dispose(); target.dispose(); depth.dispose();
      device?.removeEventListener('uncapturederror', onError); renderer.dispose();
    }
  }
  const source = new BufferGeometry();
  source.setAttribute('position', new BufferAttribute(new Float32Array([-5, 493, -5, -5, 493, 5, 5, 493, 5, -5, 493, -5, 5, 493, 5, 5, 493, -5]), 3));
  source.setAttribute(BIOME_WEIGHTS_ATTRIBUTE, new BufferAttribute(new Float32Array(Array.from({ length: 6 }, () => [0, 0, 1, 0]).flat()), 4));
  const worker = new IcePlateRuntimeWorker();
  const reference = buildIcePlateGeometry(source);
  try {
    const result = await worker.generate(source);
    check(result && reference, 'Worker must generate ice');
    const actual = result.getAttribute('position').array, expected = reference.getAttribute('position').array;
    check(actual.length === expected.length && actual.every((value, i) => value === expected[i]), 'Worker geometry must exactly match synchronous geometry');
    check(source.getAttribute('position').array.byteLength > 0, 'Terrain buffers must remain attached');
    result.dispose();
    results.push('Worker: exact ice geometry and source ownership passed');
  } finally { worker.dispose(); reference?.dispose(); source.dispose(); }
  const canvas = document.createElement('canvas');
  canvas.width = 32; canvas.height = 32;
  const host = document.createElement('div'); document.body.appendChild(host); host.appendChild(canvas);
  const renderer = new WebGPURenderer({ canvas, forceWebGL: true });
  await renderer.init();
  extend({ Group });
  const root = createRoot(canvas);
  await root.configure({ gl: renderer, frameloop: 'never', size: { width: 32, height: 32, top: 0, left: 0 } });
  let resolveReady!: (value: { world: PhysicsWorld; advance: (time: number) => void; rapier: ReturnType<typeof useRapier>['rapier'] }) => void;
  const ready = new Promise<Parameters<typeof resolveReady>[0]>(resolve => { resolveReady = resolve; });
  const probe = createElement(PhysicsProbe, { key: 'probe', report: (world: PhysicsWorld, advance: (time: number) => void, rapier: ReturnType<typeof useRapier>['rapier']) => resolveReady({ world, advance, rapier }) });
  const tile = { id: 0, vertices: new Float32Array([-5, 500, -5, 5, 500, -5, 0, 500, 5]), indices: new Uint32Array([0, 2, 1]), centerDirection: [0, 1, 0] as [number, number, number], angularRadius: 0.1 };
  const renderHarness = (terrain: boolean, labelVisible = true) => root.render(createElement(Physics, { gravity: [0, 0, 0], timeStep: 'vary', children: createElement(ProjectedLabels, { children: [probe, createElement('group', { key: 'label-parent', visible: labelVisible }, createElement(ProjectedLabel, { children: 'cpu-label-check' })), terrain ? createElement(TerrainColliderStreamer, { key: 'terrain', tiles: [tile], initialAnchor: [0, 500, 0] }) : null] }) }));
  renderHarness(false);
  try {
    const { world, advance, rapier } = await Promise.race([ready, new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Rapier provider did not mount')), 10000))]);
    await new Promise(resolve => setTimeout(resolve, 50));
    const body = world.createRigidBody(rapier.RigidBodyDesc.dynamic().setLinvel(1, 0, 0));
    world.createCollider(rapier.ColliderDesc.ball(0.5), body);
    const owner = {};
    setCpuFrameProfilerActive(true);
    advance(1);

    check(host.textContent?.includes('cpu-label-check'), 'Central label portal must mount');
    const label = Array.from(host.querySelectorAll('div')).find(element => element.textContent === 'cpu-label-check' && element.style.position === 'absolute' && element.style.transformOrigin === '0px 0px');
    check(label && label.style.display !== 'none' && label.style.transform.includes('translate3d'), 'Central labels must project after automatic render');
    let writes = 0;
    const observer = new MutationObserver(records => { writes += records.length; }); observer.observe(label, { attributes: true });
    advance(1.001); await new Promise(resolve => setTimeout(resolve, 20));
    check(writes === 0, 'Stationary labels must avoid repeated style writes'); observer.disconnect();
    renderHarness(false, false); await new Promise(resolve => setTimeout(resolve, 20)); advance(1.002);
    check(label.style.display === 'none', 'Hidden ancestors must hide cached labels');
    renderHarness(false, true); await new Promise(resolve => setTimeout(resolve, 20)); advance(1.003);
    check(label.style.display !== 'none', 'Visible ancestors must restore cached labels');
    const initial = body.translation().x;

    setColliderReadiness(world, owner, false);
    advance(1.02); advance(1.04);
    check(body.translation().x === initial && !isColliderWorldReady(world), 'Unprepared collider stream must pause actual Rapier stepping');
    setColliderReadiness(world, owner, true);
    advance(1.06);
    check(body.translation().x > initial, 'Prepared collider stream must resume actual Rapier stepping');
    const events = readCpuProfileCapture().events;
    for (const name of ['Physics total', 'Physics step', 'Physics bridge', 'Physics events']) check(events.some(event => event.name === name), `Missing actual ${name} boundary`);
    world.removeRigidBody(body);
    const waitCount = async (count: number) => {
      for (let attempt = 0; attempt < 100 && world.colliders.len() !== count; attempt++) await new Promise(resolve => setTimeout(resolve, 20));
      check(world.colliders.len() === count, `Terrain residency must reach ${count} colliders`);
    };
    for (let cycle = 0; cycle < 20; cycle++) {
      renderHarness(true); await waitCount(1);
      renderHarness(false); await waitCount(0);
    }
    results.push('R3F/Rapier: pause/resume, complete profiling, central DOM labels and 20 native terrain mount/unmount cycles passed');
  } finally {
    setCpuFrameProfilerActive(false); root.unmount();
    await new Promise(resolve => setTimeout(resolve, 600));
    check(!host.textContent?.includes('cpu-label-check'), 'Central label registry must clean up on unmount'); host.remove();
  }
  const listener = new AudioListener();
  await listener.context.suspend();
  const originalLoad = sound.load;
  const audioBuffer = listener.context.createBuffer(1, 480, 48000);
  sound.load = async () => audioBuffer;
  sound.setListener(listener);
  try {
    for (let cycle = 0; cycle < 20; cycle++) {
      const audio = await sound.play('weaponFire'); check(audio, 'Audio fixture must create a voice');
      audio.stop();
      check((sound as unknown as { active: Set<unknown> }).active.size === 0, 'Manual stop must release voice ownership');
      audio.play(); audio.onEnded();
      check(!audio.isPlaying && (sound as unknown as { active: Set<unknown> }).active.size === 0, 'Natural end must release voice and preserve Three state');
      audio.stop();
    }
    let resolveBuffer!: (buffer: AudioBuffer) => void;
    sound.load = () => new Promise(resolve => { resolveBuffer = resolve; });
    const pending = sound.play('weaponFire'); sound.stopAll(); resolveBuffer(audioBuffer);
    check(await pending === null, 'stopAll must cancel voices waiting for decode');
    results.push('Audio: 20 actual AudioNode stop/replay/end cycles and pending-load cancellation passed');
  } finally { sound.stopAll(); sound.setListener(null); sound.load = originalLoad; await listener.context.close(); }
  return { checks: results, environment: { userAgent: navigator.userAgent, hardwareConcurrency: navigator.hardwareConcurrency,
    devicePixelRatio: window.devicePixelRatio, testResolution: [32, 32], adapters }, fullGameplayBaseline: false };
}
