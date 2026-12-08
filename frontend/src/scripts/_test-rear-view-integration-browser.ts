import { createElement, Fragment, useLayoutEffect } from 'react';
import { createRoot as createDomRoot } from 'react-dom/client';
import { createRoot, useFrame, useThree } from '@react-three/fiber';
import { createWorld } from 'koota';
import { WorldProvider } from 'koota/react';
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three/webgpu';
import { CharacterRef, type Character } from '../core/traits/CharacterRef';
import { IsPlayer } from '../core/traits/IsPlayer';
import RearViewRenderer from '../features/camera/rearView/RearViewRenderer';
import { DamageIndicator } from '../features/ui/components/DamageIndicator';
import NetworkEventDrainer from '../global/lifecycles/NetworkEventDrainer';
import { GraphicsRuntimeContext } from '../features/graphic/settings/GraphicsRuntimeContext';
import type { GraphicsRuntime } from '../features/graphic/settings/GraphicsRuntimeContext';
import { resolveGraphicsSettings } from '../features/graphic/settings/resolveGraphicsSettings';
import { GRAPHICS_SNAPSHOTS } from '../features/graphic/settings/snapshots';
import { getRendererBackendName } from '../features/graphic/renderer/rendererCapabilities';
import { useSettingsStore } from '../features/accounts/settings/stores/useSettingsStore';
import { createDefaultSettings } from '../features/accounts/settings/constants';
import { useSceneStore } from '../scenes/stores/useSceneStore';
import { useLoadingStore } from '../features/ui/stores/useLoadingStore';
import { usePlayerDeathStore } from '../features/player/death/stores/usePlayerDeathStore';
import { usePlayerStatsStore } from '../features/player/stores/usePlayerStatsStore';
import { useNetworkStore } from '../features/network/stores/useNetworkStore';
import { usePlanetReturnStore } from '../scenes/stores/usePlanetReturnStore';
import { useCameraStore } from '../features/camera/stores/useCameraStore';
import { useDamageFeedbackStore } from '../features/player/damage/useDamageFeedbackStore';
import { pendingPlayerDamages, queuePlayerDamage } from '../features/network/networkEventQueue';
import { prepareGameplayViews } from '../features/graphic/gpuPreparation/gameplayPreparation';

const wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
const frames = () => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
function check(value: unknown, message: string) { if (!value) throw new Error(message); }
type Advance = (time: number) => void;

function Driver({ ready }: { ready: (advance: Advance, scene: THREE.Scene) => void }) {
  const advance = useThree(state => state.advance);
  const scene = useThree(state => state.scene);
  const active = useLoadingStore(state => state.isTransitionComplete);
  useLayoutEffect(() => ready(advance, scene), [ready, advance, scene]);
  useFrame(({ gl, scene, camera }) => gl.render(scene, camera), 1);
  return createElement(Fragment, null, createElement(NetworkEventDrainer), createElement(RearViewRenderer, { enabled: active }));
}

/** Real ECS -> network drainer -> HUD and R3F render-component path, with a small local scene. */
export async function testRearViewIntegrationBrowser(forceWebGL: boolean) {
  await RAPIER.init();
  const physics = new RAPIER.World({ x: 0, y: 0, z: 0 });
  const body = physics.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 500, 0));
  const world = createWorld();
  world.spawn(IsPlayer(), CharacterRef({ world: physics, get position() { return body.translation(); },
    up: new THREE.Vector3(0, 1, 0), rigidBody: body, isProne: false } as unknown as Character));
  const canvas = document.createElement('canvas'), hud = document.createElement('div');
  document.body.replaceChildren(canvas, hud);
  const renderer = new THREE.WebGPURenderer({ canvas, forceWebGL }); await renderer.init();
  const backend = getRendererBackendName(renderer);
  const camera = new THREE.PerspectiveCamera(75, 640 / 480, .05, 1000);
  camera.position.set(0, 501, 0); camera.updateMatrixWorld();
  const errors: string[] = [];
  const device = (renderer.backend as unknown as { device?: GPUDevice }).device;
  const gpuError = (event: GPUUncapturedErrorEvent) => errors.push(event.error.message);
  device?.addEventListener('uncapturederror', gpuError);
  const render = renderer.render.bind(renderer);
  let rearRenders = 0, disposals = 0;
  const targets = new Set<THREE.RenderTarget>();
  renderer.render = (scene, view) => {
    if (view.name === 'RearViewCamera') {
      rearRenders++;
      const target = renderer.getRenderTarget()!;
      if (!targets.has(target)) { targets.add(target); target.addEventListener('dispose', () => disposals++); }
    }
    render(scene, view);
  };
  const root = createRoot(canvas);
  await root.configure({ gl: renderer, camera, frameloop: 'never', size: { width: 640, height: 480, top: 0, left: 0 } });
  const effective = resolveGraphicsSettings(GRAPHICS_SNAPSHOTS.low.values, {
    backend, deviceDpr: 1, width: 640, height: 480, maxTextureSize: 4096, postprocessingDisabled: false, scope: 'game',
  });
  const runtime: GraphicsRuntime = { effective, run: operation => { operation(); return true; }, rendered: () => {} };
  useSettingsStore.getState().hydrate(createDefaultSettings());
  useSceneStore.setState({ currentScene: 'EMBER_PLANET' });
  useLoadingStore.setState({ isTransitionComplete: true, playerSpawnStatus: 'ready', isPlayerPhysicsFrozen: false });
  usePlayerDeathStore.setState({ status: 'alive', respawnPending: false });
  usePlayerStatsStore.setState({ health: 300, maxHealth: 300, serverHealthRevision: -1, position: [0, 500, 0] });
  useNetworkStore.setState({ roomId: '', playerId: 'integration-local', connectionState: 'disconnected' });
  usePlanetReturnStore.setState({ phase: 'idle' });
  useCameraStore.setState({ basicCameraRef: camera, isDebugCamera: false });
  const hudRoot = createDomRoot(hud);
  let resolveReady!: (advance: Advance, scene: THREE.Scene) => void;
  const ready = new Promise<{ advance: Advance; scene: THREE.Scene }>(resolve => {
    resolveReady = (advance, scene) => resolve({ advance, scene });
  });
  root.render(createElement(WorldProvider, { world, children: createElement(GraphicsRuntimeContext.Provider, { value: runtime }, createElement(Driver, { ready: resolveReady })) }));
  hudRoot.render(createElement(DamageIndicator));
  const hiddenDescriptor = Object.getOwnPropertyDescriptor(document, 'hidden');
  try {
    const { advance, scene } = await ready; await frames();
    const tick = () => advance(performance.now() / 1000);
    useLoadingStore.setState({ isTransitionComplete: false }); await frames();
    tick(); check(rearRenders === 0, 'inactive landing must not render the rear view');
    await prepareGameplayViews(scene, camera, operation => operation(), () => false);
    check(rearRenders === 1, 'the mounted inactive component must prepare its rear pass before reveal');
    await prepareGameplayViews(scene, camera, operation => operation(), () => false);
    check(rearRenders === 1, 'repeated readiness checks must reuse the prepared rear pass');
    useLoadingStore.setState({ isTransitionComplete: true }); await frames();
    tick(); check(rearRenders === 2 && targets.size === 1, 'landing must retain the prepared rear camera and target');
    const hit = { playerId: 'integration-local', hp: 290, maxHealth: 300, damage: 10, healthRevision: 1,
      sourcePosition: { x: 0, y: 500, z: 10 }, damageKind: 'HITSCAN' as const };
    queuePlayerDamage(hit); tick(); await frames();
    check(usePlayerStatsStore.getState().health === 290, 'server health must reach the live HUD');
    const feedback = useDamageFeedbackStore.getState();
    check(feedback.hits.length === 1 && feedback.rearHitUntil > feedback.hits[0].createdAt, 'rear hit must reach mirror feedback');
    const arcs = [...hud.querySelectorAll<SVGPathElement>('.damage-indicator__arc')];
    check(arcs.some(arc => +arc.style.opacity > 0 && arc.getAttribute('transform') === 'rotate(180 80 80)'), 'incoming rear damage must appear below the reticle');
    camera.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI); tick(); await frames();
    check(arcs.some(arc => +arc.style.opacity > 0 && Math.abs(parseFloat(arc.getAttribute('transform')!.slice(7))) < .001), 'turning must move the live damage arc to the front');
    queuePlayerDamage(hit); tick(); check(useDamageFeedbackStore.getState().hits[0].damage === 10, 'replays must not duplicate live feedback');
    useSettingsStore.getState().updateSettings({ hud: { rearView: { enabled: false } } }); await frames();
    const stopped = rearRenders; tick(); check(rearRenders === stopped && disposals === 1, 'disabling must release the live target and stop rendering');
    check(useDamageFeedbackStore.getState().hits.length === 1, 'disabling the mirror must preserve damage feedback');
    useSettingsStore.getState().updateSettings({ hud: { rearView: { enabled: true } } }); await frames(); tick();
    check(targets.size === 2 && rearRenders > stopped, 're-enabling must allocate a fresh target');
    const beforeDeath = rearRenders;
    usePlayerDeathStore.getState().triggerDeath('combat'); tick();
    check(rearRenders === beforeDeath && useDamageFeedbackStore.getState().hits.length === 0, 'death must stop the mirror and clear feedback');
    usePlayerDeathStore.getState().markAlive(); tick(); check(rearRenders > beforeDeath, 'respawn must refresh immediately');
    const beforeHidden = rearRenders;
    Object.defineProperty(document, 'hidden', { configurable: true, value: true }); document.dispatchEvent(new Event('visibilitychange')); tick();
    check(rearRenders === beforeHidden, 'hidden tabs must not submit rear renders');
    Object.defineProperty(document, 'hidden', { configurable: true, value: false }); document.dispatchEvent(new Event('visibilitychange')); tick();
    check(rearRenders > beforeHidden, 'foreground restoration must invalidate the cached image');
    const beforeLoading = rearRenders;
    useLoadingStore.setState({ isPlayerPhysicsFrozen: true }); tick(); check(rearRenders === beforeLoading, 'spawn loading must pause rear rendering');
    useLoadingStore.setState({ isPlayerPhysicsFrozen: false }); tick(); check(rearRenders > beforeLoading, 'loading completion must refresh immediately');
    const beforeScene = rearRenders;
    useSceneStore.setState({ currentScene: 'PLANET' }); tick(); check(rearRenders === beforeScene, 'other scenes must suppress rear rendering');
    useSceneStore.setState({ currentScene: 'EMBER_PLANET' }); tick(); check(rearRenders > beforeScene, 'returning to combat must refresh immediately');
    await device?.queue.onSubmittedWorkDone(); check(errors.length === 0, errors.join('\n'));
  } finally {
    if (hiddenDescriptor) Object.defineProperty(document, 'hidden', hiddenDescriptor); else Reflect.deleteProperty(document, 'hidden');
    root.unmount(); hudRoot.unmount(); await wait(600);
    device?.removeEventListener('uncapturederror', gpuError);
    renderer.dispose(); world.destroy(); physics.free();
    useCameraStore.setState({ basicCameraRef: null }); useDamageFeedbackStore.getState().clear(); pendingPlayerDamages.length = 0;
  }
  check(disposals === 2, 'unmount must dispose the replacement target');
  return { backend, passed: ['inactive landing preparation and reuse', 'retained prepared pass on reveal', 'ECS damage to HUD', '300 HP feedback', 'camera-relative live arcs', 'replay suppression', 'live settings toggle',
    'target recreation/disposal', 'death/respawn', 'tab visibility', 'spawn loading', 'scene transitions', 'GPU validation'] };
}
