import { canCaptureMovementInput } from '@/features/player/movementInput';
import { useCharacterInputStore } from '@/features/player/stores/useCharacterInputStore';
import { useCameraUiStore } from '@/features/camera/cameraPointerLockPolicy';
import { isColliderWorldReady } from '@/global/utils/colliderReadiness';
import { _roots } from '@react-three/fiber';
import type { World as RapierWorld, Collider } from '@dimforge/rapier3d-compat';
import type { World } from 'koota';
import type { WebGPURenderer } from 'three/webgpu';
import { IsPlayer } from '@/core/traits/IsPlayer';
import { SnowballRef } from '@/core/traits/SnowballRef';
import type { Mesh } from 'three';
import { CharacterRef } from '@/core/traits/CharacterRef';
import { useSceneStore } from '@/scenes/stores/useSceneStore';
import { useLoadingStore } from '@/features/ui/stores/useLoadingStore';
import { useEntryUiStore } from '@/scenes/stores/useEntryUiStore';
import { usePlanetReturnStore } from '@/scenes/stores/usePlanetReturnStore';
import { useNetworkStore } from '@/features/network/stores/useNetworkStore';
import { usePlayerDeathStore } from '@/features/player/death/stores/usePlayerDeathStore';
import { useSpawnStore } from '@/features/spawn/stores/useSpawnStore';
import { useRemotePlayerStore } from '@/features/player/stores/useRemotePlayerStore';
import { getRendererBackendName } from '@/features/graphic/renderer/rendererCapabilities';

type Fiber = { memoizedProps?: { value?: unknown }; child?: Fiber; sibling?: Fiber };
function contexts() {
  const root = [..._roots.values()].at(-1);
  let physics: RapierWorld | null = null, ecs: World | null = null;
  const stack: (Fiber | undefined)[] = [(root?.fiber as unknown as { current: Fiber })?.current];
  while (stack.length) {
    const fiber = stack.pop(); if (!fiber) continue;
    const value = fiber.memoizedProps?.value as { world?: RapierWorld; query?: unknown; spawn?: unknown } | undefined;
    if (value?.world?.characterControllers) physics = value.world;
    if (value?.query && value?.spawn) ecs = value as unknown as World;
    stack.push(fiber.child, fiber.sibling);
  }
  return { state: root?.store.getState(), physics, ecs };
}

export function snapshot() {
  const { state, physics, ecs } = contexts();
  const model = state?.scene?.getObjectByName('local-player-visual');
  const materials: string[] = [];
  model?.traverse(object => {
    const mesh = object as import('three').Mesh;
    if (mesh.isMesh) for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) { if (material.userData.blink) materials.push(material.uuid); }
  });
  let bodyColliderEnabled: boolean | null = null;
  let position: { x: number; y: number; z: number } | null = null;
  ecs?.query(IsPlayer, CharacterRef).updateEach(([, character]) => { position = character.rigidBody.translation(); bodyColliderEnabled = character.characterCollider.isEnabled(); });
  let remoteBodies = 0;
  physics?.bodies.forEach(body => { if ((body.userData as { peerId?: string } | undefined)?.peerId) remoteBodies++; });
  const loading = useLoadingStore.getState(), entry = useEntryUiStore.getState(), network = useNetworkStore.getState();
  return { scene: useSceneStore.getState().currentScene, spawn: loading.playerSpawnStatus, error: loading.playerSpawnError,
    revealed: loading.isTransitionComplete, frozen: loading.isPlayerPhysicsFrozen, shaders: loading.shaderStatus,
    preview: entry.previewReady, selected: entry.selectedPlanetIndex, pendingPreview: entry.pendingPlanetIndex, preparedPreviews: entry.preparedPreviews, returnPhase: usePlanetReturnStore.getState().phase,
    network: network.connectionState, room: network.roomId, initialSync: network.initialSyncRoomId === network.roomId,
    death: usePlayerDeathStore.getState().status, pendingRespawn: usePlayerDeathStore.getState().respawnPending,
    model: model?.uuid ?? null, materials, position, bodyColliderEnabled,
    controllers: physics?.characterControllers.size ?? null, bodies: physics?.bodies.len() ?? null, colliders: physics?.colliders.len() ?? null,
    remoteBodies, remoteCount: Object.keys(useRemotePlayerStore.getState().remotePlayers).length,
    renderer: state?.gl ? getRendererBackendName(state.gl as unknown as WebGPURenderer) : null,
    visible: !document.hidden, focused: document.hasFocus(), captureMovement: canCaptureMovementInput(),
    forwardInput: useCharacterInputStore.getState().forward, menuOpen: useCameraUiStore.getState().menuOpen,
    activityAllowed: network.canSendActivity?.() ?? false, colliderReady: physics ? isColliderWorldReady(physics) : false,
    heapBytes: (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? null };
}

export function die() { usePlayerDeathStore.getState().triggerDeath('environment'); }
export function getGameplayRenderState() { return contexts().state; }
export function getGameplayTestContexts() { return contexts(); }
export function startEmberPreviewAudit() {
  const terrain = () => contexts().state?.scene.getObjectByName('preview-ember-terrain-meshes');
  const original = terrain()?.children.filter(object => (object as Mesh).isMesh) as Mesh[] | undefined;
  if (!original?.length) throw new Error('Ember preview terrain is missing');
  const ids = original.map(mesh => `${mesh.uuid}:${mesh.geometry.uuid}:${(mesh.material as import('three').Material).uuid}`);
  const result = { frames: 0, loadingFrames: 0, chunks: ids.length, failures: [] as string[] };
  let stopped = false;
  const sample = () => {
    if (stopped) return;
    if (useSceneStore.getState().currentScene === 'PLANET_SELECT' && useEntryUiStore.getState().phase === 'idle') {
      result.frames++;
      if (useSpawnStore.getState().landingPosition) result.loadingFrames++;
      const meshes = terrain()?.children.filter(object => (object as Mesh).isMesh) as Mesh[] | undefined;
      const current = meshes?.map(mesh => `${mesh.uuid}:${mesh.geometry.uuid}:${(mesh.material as import('three').Material).uuid}`);
      if (String(current) !== String(ids) || meshes?.some(mesh => !mesh.visible)) {
        if (!result.failures.length) result.failures.push(`Preview changed during loading: ${meshes?.length ?? 0}/${ids.length} chunks`);
      }
    }
    requestAnimationFrame(sample);
  };
  requestAnimationFrame(sample);
  return () => { stopped = true; return result; };
}
export function snowVisualSnapshot() {
  const { state, ecs } = contexts();
  const group = state?.scene.getObjectByName('snowball-skid-marks');
  const trail = group?.children.find(object => (object as Mesh).isMesh) as Mesh | undefined;
  const snowballs: { id: string; body: number; enabled: boolean; score: number; radius: number }[] = [];
  ecs?.query(SnowballRef).updateEach(([ball]) => snowballs.push({
    id: ball.id, body: ball.rigidBody.handle, enabled: ball.rigidBody.isEnabled(), score: ball.score, radius: ball.radius,
  }));
  return { snowballs, trail: trail ? { mesh: trail.uuid, geometry: trail.geometry.uuid,
    material: (Array.isArray(trail.material) ? trail.material[0] : trail.material).uuid,
    visible: trail.visible, count: trail.geometry.drawRange.count } : null };
}
let restoreCollider: (() => void) | null = null;
export function failControllerSetup() {
  const { ecs } = contexts();
  ecs?.query(IsPlayer, CharacterRef).updateEach(([, character]) => {
    const body = character.rigidBody, original = body.collider;
    body.collider = () => null as unknown as Collider;
    restoreCollider = () => { body.collider = original; };
  });
  if (!restoreCollider) throw new Error('No local character to inject setup failure');
  useLoadingStore.getState().beginPlayerSpawn();
  useSpawnStore.getState().requestRespawn();
}
export function restoreControllerSetup() { restoreCollider?.(); restoreCollider = null; }
export function dismissToDeath() { usePlayerDeathStore.getState().triggerDeath('environment'); }
export function actions() { return { scene: useSceneStore, entry: useEntryUiStore, loading: useLoadingStore, network: useNetworkStore }; }
