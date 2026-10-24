import { AmbientLight, BufferAttribute, BufferGeometry, DepthTexture, Matrix4, Mesh, PerspectiveCamera, PlaneGeometry, RenderTarget, Scene } from 'three';
import { MeshBasicNodeMaterial, WebGPURenderer } from 'three/webgpu';
import { VFXParticleSystem } from 'core-vfx';
import { WaterNodeMaterial } from '../features/graphic/materials/WaterMaterial';
import { WaterPassVisibility } from '../features/planet/waterPassVisibility';
import { WaterDepthCache } from '../features/planet/waterDepthCache';
import { prepareVfxDormancy, updateDormantVfx } from '../features/graphic/effects/vfxDormancy';
import { IcePlateRuntimeWorker } from '../features/planet/ice/icePlateRuntimeWorker';
import { buildIcePlateGeometry } from '../features/planet/ice/icePlateGeometry';
import { BIOME_WEIGHTS_ATTRIBUTE } from '../features/biome';
import { createElement, useEffect } from 'react';
import { createRoot, useThree } from '@react-three/fiber';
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
  canvas.width = 32; canvas.height = 32; document.body.appendChild(canvas);
  const renderer = new WebGPURenderer({ canvas, forceWebGL: true });
  await renderer.init();
  const root = createRoot(canvas);
  await root.configure({ gl: renderer, frameloop: 'never', size: { width: 32, height: 32, top: 0, left: 0 } });
  let resolveReady!: (value: { world: PhysicsWorld; advance: (time: number) => void; rapier: ReturnType<typeof useRapier>['rapier'] }) => void;
  const ready = new Promise<Parameters<typeof resolveReady>[0]>(resolve => { resolveReady = resolve; });
  root.render(createElement(Physics, { gravity: [0, 0, 0], timeStep: 'vary', children: createElement(PhysicsProbe, { report: (world, advance, rapier) => resolveReady({ world, advance, rapier }) }) }));
  try {
    const { world, advance, rapier } = await Promise.race([ready, new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Rapier provider did not mount')), 10000))]);
    const body = world.createRigidBody(rapier.RigidBodyDesc.dynamic().setLinvel(1, 0, 0));
    world.createCollider(rapier.ColliderDesc.ball(0.5), body);
    const owner = {};
    setCpuFrameProfilerActive(true);
    advance(1);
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
    results.push('R3F/Rapier: actual pause/resume and complete profiling boundaries passed');
  } finally { setCpuFrameProfilerActive(false); root.unmount(); canvas.remove(); }
  return { checks: results, environment: { userAgent: navigator.userAgent, hardwareConcurrency: navigator.hardwareConcurrency,
    devicePixelRatio: window.devicePixelRatio, testResolution: [32, 32], adapters }, fullGameplayBaseline: false };
}
