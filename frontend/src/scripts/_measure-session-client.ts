// Imported only by the isolated browser benchmark; does not change production paths.
import * as THREE from 'three';
import { _roots, addEffect, addAfterEffect } from '@react-three/fiber';
import { getGameplayTestContexts, snapshot } from './_test-tps-gameplay-bridge';
import { pendingRemoteTransforms } from '@/features/network/networkEventQueue';
import { useRemotePlayerStore } from '@/features/player/stores/useRemotePlayerStore';
import { useNameTagStore } from '@/features/nameTag/stores/useNameTagStore';
import { remoteNetworkTransforms } from '@/features/player/remotePlayerRegistry';
import * as profiler from '@/global/utils/cpuFrameProfiler';
import { installRendererCpuProfiler } from '@/global/utils/rendererCpuProfiler';
import { readRendererCapabilities, setRendererTimestampTracking } from '@/features/graphic/renderer/rendererCapabilities';
import { TimestampQuery } from 'three/webgpu';
import { setRemoteAvatarCullingEnabled } from '@/features/player/remoteAvatarCulling';

const ids = Array.from({ length: 19 }, (_, index) => `measure-peer-${index}`);
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const percentile = (values: number[], ratio: number) => values.length ? [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * ratio))] : null;
let timer: ReturnType<typeof setInterval> | undefined;
let cleanup: (() => void)[] = [];
let originalCamera: { position: THREE.Vector3; quaternion: THREE.Quaternion } | undefined;
let frozenCamera: { position: THREE.Vector3; quaternion: THREE.Quaternion } | undefined;
let direction: THREE.Vector3;
let base: THREE.Vector3;
let nearCenter: THREE.Vector3;
let count = 0;
let distance = 14;
let moving = true;
let receivedUpdates = 0;
const shadowDefaults = new WeakMap<THREE.Object3D, boolean>();

export function setup() {
  const { state } = getGameplayTestContexts();
  if (!state) throw new Error('No render state');
  const s = snapshot();
  const position = s.position as { x: number; y: number; z: number } | null;
  if (!position) throw new Error('No local player');
  base = new THREE.Vector3(position.x, position.y, position.z);
  const up = base.clone().normalize();
  direction = new THREE.Vector3().subVectors(base, state.camera.position).projectOnPlane(up).normalize();
  if (direction.lengthSq() < 0.1) direction.set(0, 0, 1).projectOnPlane(up).normalize();
  nearCenter = base.clone().addScaledVector(direction, 14).normalize().multiplyScalar(base.length());
  originalCamera = { position: state.camera.position.clone(), quaternion: state.camera.quaternion.clone() };
  frozenCamera = { position: originalCamera.position.clone(), quaternion: originalCamera.quaternion.clone() };
  const root = [..._roots.values()].at(-1);
  if (!root) throw new Error('No canvas root');
  cleanup.push(state.internal.subscribe({ current: () => {
    if (frozenCamera) { state.camera.position.copy(frozenCamera.position); state.camera.quaternion.copy(frozenCamera.quaternion); state.camera.updateMatrixWorld(); }
  } }, 0.8, root.store));
  const capabilities = readRendererCapabilities(state.gl as never);
  if (capabilities.timestampQuery) setRendererTimestampTracking(state.gl as never, true);
  cleanup.push(installRendererCpuProfiler(state.gl as never, state.scene, () => state.camera));
  cleanup.push(addEffect(() => profiler.beginCpuFrame()), addAfterEffect(() => profiler.finishCpuFrame()));
  const update = () => {
    if (!count) return;
    const center = distance === 14 ? nearCenter : base.clone().addScaledVector(direction, distance).normalize().multiplyScalar(base.length());
    const normal = center.clone().normalize();
    const tangent = new THREE.Vector3().crossVectors(normal, direction).normalize();
    const bitangent = new THREE.Vector3().crossVectors(normal, tangent).normalize();
    const seconds = moving ? performance.now() / 1000 : 0;
    for (let index = 0; index < count; index++) {
      const angle = index / 19 * Math.PI * 2 + seconds * 0.3;
      const position = center.clone().addScaledVector(tangent, Math.cos(angle) * (3 + index % 3))
        .addScaledVector(bitangent, Math.sin(angle) * (3 + index % 3)).normalize().multiplyScalar(base.length());
      const quaternion = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), position.clone().normalize());
      pendingRemoteTransforms.set(ids[index], { scene: 'PLANET', position: { x: position.x, y: position.y, z: position.z },
        rotation: { x: quaternion.x, y: quaternion.y, z: quaternion.z, w: quaternion.w }, isProne: false, bodyScale: 1 });
      receivedUpdates++;
    }
  };
  timer = setInterval(update, 50);
  return { snapshot: s, capabilities, fixture: '19 synthetic peers through the real network event drainer at 20 Hz; no socket or JSON parsing' };
}

export async function configure(options: { count: number; distance?: number; moving?: boolean; hidden?: boolean; physicsDisabled?: boolean; rearCamera?: boolean; noShadows?: boolean; culling?: boolean }) {
  setRemoteAvatarCullingEnabled(options.culling ?? true);
  count = options.count; distance = options.distance ?? 14; moving = options.moving ?? true;
  const { state, physics } = getGameplayTestContexts();
  if (!state || !originalCamera) throw new Error('Setup required');
  if (!count) for (const id of ids) { pendingRemoteTransforms.delete(id); useRemotePlayerStore.getState().removeRemotePlayer(id); remoteNetworkTransforms.delete(id); useNameTagStore.getState().removeNameTag(id); }
  else ids.slice(0, count).forEach((id, index) => useNameTagStore.getState().applySync({ peerId: id, displayName: `Measure${index + 1}`, updatedAt: Date.now() }));
  frozenCamera = { position: originalCamera.position.clone(), quaternion: originalCamera.quaternion.clone() };
  if (options.rearCamera) frozenCamera.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI));
  await sleep(4500); // Includes entry dissolve and teleport stabilization; excluded from samples.
  const group = state.scene.getObjectByName('remote-player-visuals');
  if (group) {
    group.visible = !options.hidden;
    group.traverse(object => {
      if (!(object as THREE.Mesh).isMesh) return;
      if (!shadowDefaults.has(object)) shadowDefaults.set(object, object.castShadow);
      object.castShadow = options.noShadows ? false : shadowDefaults.get(object)!;
    });
  }
  physics?.bodies.forEach(body => { if (ids.includes((body.userData as { peerId?: string })?.peerId ?? '')) body.setEnabled(!options.physicsDisabled); });
  await sleep(1000);
  const distances: number[] = [];
  let inCameraFrustum = 0;
  state.camera.updateMatrixWorld();
  const frustum = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(state.camera.projectionMatrix, state.camera.matrixWorldInverse));
  physics?.bodies.forEach(body => {
    if (!ids.includes((body.userData as { peerId?: string })?.peerId ?? '')) return;
    const p = body.translation();
    const position = new THREE.Vector3(p.x, p.y, p.z);
    distances.push(position.distanceTo(base));
    if (frustum.intersectsSphere(new THREE.Sphere(position, 2))) inCameraFrustum++;
  });
  let enabledBodies = 0;
  physics?.bodies.forEach(body => { if (ids.includes((body.userData as { peerId?: string })?.peerId ?? '') && body.isEnabled()) enabledBodies++; });
  const avatars: { visible: boolean; details: number; shadows: number }[] = [];
  group?.traverse(object => {
    if (object.name !== 'remote-player-avatar') return;
    let details = 0, shadows = 0;
    object.traverse(child => { if (child.userData.remoteAvatarDetail && child.visible) details++; if ((child as THREE.Mesh).isMesh && child.castShadow) shadows++; });
    avatars.push({ visible: object.visible, details, shadows });
  });
  return { snapshot: snapshot(), remoteGroupFound: Boolean(group), fixtureBodies: distances.length, enabledBodies, avatars,
    distanceMin: distances.length ? Math.min(...distances) : null, distanceMax: distances.length ? Math.max(...distances) : null, inCameraFrustum };
}

export async function measure(milliseconds = 8000) {
  const { state } = getGameplayTestContexts();
  if (!state) throw new Error('No renderer');
  profiler.setCpuFrameProfilerActive(true);
  const values: number[] = [], draws: number[] = [], gpuRender: number[] = [], gpuCompute: number[] = [];
  const updateBefore = receivedUpdates;
  let running = true, previous = performance.now(), gpuPending = false;
  const capabilities = readRendererCapabilities(state.gl as never);
  const renderer = state.gl as unknown as import('three/webgpu').WebGPURenderer;
  const callbackRestores: (() => void)[] = [];
  const callbackCounts: Record<string, number> = {};
  for (const subscriber of state.internal.subscribers) {
    const original = subscriber.ref.current;
    const source = original.toString();
    const name = source.includes('latestTransform') && source.includes('targetPositionRef') ? 'Remote pose callbacks'
      : source.includes('blinkState') && source.includes('hitRef') ? 'Model hit/blink callbacks (all models)'
      : source.includes('visualElapsed') && source.includes('slimeRef') ? 'Model animation callbacks (all models)' : '';
    if (!name) continue;
    callbackCounts[name] = (callbackCounts[name] ?? 0) + 1;
    const measured: typeof original = (...args) => {
      const started = performance.now();
      try { return original(...args); }
      finally { profiler.recordCpuSection(name, performance.now() - started); }
    };
    subscriber.ref.current = measured;
    callbackRestores.push(() => { if (subscriber.ref.current === measured) subscriber.ref.current = original; });
  }
  const gpuTimer = setInterval(async () => {
    if (!capabilities.timestampQuery || gpuPending) return;
    gpuPending = true;
    try {
      const [render, compute] = await Promise.all([renderer.resolveTimestampsAsync(TimestampQuery.RENDER), renderer.resolveTimestampsAsync(TimestampQuery.COMPUTE)]);
      if (running && typeof render === 'number') gpuRender.push(render);
      if (running && typeof compute === 'number') gpuCompute.push(compute);
    } finally { gpuPending = false; }
  }, 250);
  const sample = (now: number) => {
    if (!running) return;
    values.push(now - previous); previous = now;
    draws.push(renderer.info.render.drawCalls);
    requestAnimationFrame(sample);
  };
  requestAnimationFrame(sample);
  await sleep(milliseconds);
  running = false; clearInterval(gpuTimer);
  callbackRestores.forEach(restore => restore());
  const capture = profiler.readCpuProfileCapture({ snapshot: snapshot() });
  const sections = Object.fromEntries(profiler.takeCpuSectionStats());
  const drawPassP50 = Object.fromEntries(['Main view render draws', 'Shadow/aux render draws', 'Celestial render draws', 'Water depth render draws']
    .map(name => [name, percentile(capture.frames.map(frame => frame.counters[name] ?? 0), 0.5)]));
  profiler.setCpuFrameProfilerActive(false);
  return { frames: values.length, frameP50: percentile(values, 0.5), frameP95: percentile(values, 0.95), frameP99: percentile(values, 0.99),
    meanMs: values.reduce((a, b) => a + b, 0) / values.length, over16msPct: values.filter(ms => ms > 16.7).length / values.length * 100,
    drawPassP50, gpuRenderP50: percentile(gpuRender, 0.5), gpuComputeP50: percentile(gpuCompute, 0.5),
    updates: receivedUpdates - updateBefore, callbackCounts, sections, capture };
}

export async function finish() {
  clearInterval(timer);
  await configure({ count: 0 });
  setRemoteAvatarCullingEnabled(true);
  cleanup.forEach(fn => fn()); cleanup = [];
  const { state } = getGameplayTestContexts();
  if (state && originalCamera) { state.camera.position.copy(originalCamera.position); state.camera.quaternion.copy(originalCamera.quaternion); setRendererTimestampTracking(state.gl as never, false); }
  frozenCamera = undefined;
}
