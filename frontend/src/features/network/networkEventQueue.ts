import type {
  GrenadeExplodePayload,
  ItemDebugSpawnPayload,
  ItemPickupPayload,
  GrenadeThrowPayload,
  NetworkTransform,
  SnowballSyncPayload,
  WeaponFirePayload,
} from '@/features/network/types';
import type { NameTagSyncPayload } from '@/features/nameTag/types';
import { useSceneStore } from '@/scenes/stores/useSceneStore';

/**
 * 원격 네트워크 이벤트 큐
 *
 * Socket 이벤트도 rAF 외부의 macrotask에서 실행될 수 있다.
 * 여기서 직접 Zustand를 업데이트하면 React commit이
 * Rapier stepWithEvents와 동일한 rAF 안에서 발생할 수 있어 WASM panic을 유발한다.
 *
 * 해결책: 네트워크 상태를 큐에 적재하고, NetworkEventDrainer의 useFrame(priority 1)에서
 * physics step 이후에 소비한다.
 * → React commit(MessageChannel task)은 다음 rAF 이전에 완료되므로
 *   다음 프레임의 physics step은 깨끗한 Rapier world에서 실행된다.
 */
export const pendingRemoteTransforms = new Map<string, NetworkTransform>();
export const pendingRemoteSnowballs = new Map<string, SnowballSyncPayload>();
export const pendingWeaponFires: WeaponFirePayload[] = [];
export const pendingGrenadeThrows: GrenadeThrowPayload[] = [];
export const pendingGrenadeExplosions: GrenadeExplodePayload[] = [];
export const pendingNameTags = new Map<string, NameTagSyncPayload>();
export const pendingPeerRemovals = new Set<string>();
export const pendingItemPickups: ItemPickupPayload[] = [];
export const pendingItemDebugSpawns: ItemDebugSpawnPayload[] = [];

const MAX_PENDING_ITEM_PICKUPS = 200;
const MAX_PENDING_WEAPON_FIRES = 200;
const MAX_PENDING_GRENADES = 100;

export const queueWeaponFire = (payload: WeaponFirePayload) => {
  if (useSceneStore.getState().currentScene !== 'EMBER_PLANET') return;

  pendingWeaponFires.push(payload);
  if (pendingWeaponFires.length > MAX_PENDING_WEAPON_FIRES) {
    pendingWeaponFires.splice(0, pendingWeaponFires.length - MAX_PENDING_WEAPON_FIRES);
  }
};

export const queueGrenadeThrow = (payload: GrenadeThrowPayload) => {
  if (useSceneStore.getState().currentScene !== 'EMBER_PLANET') return;

  pendingGrenadeThrows.push(payload);
  if (pendingGrenadeThrows.length > MAX_PENDING_GRENADES) {
    pendingGrenadeThrows.splice(0, pendingGrenadeThrows.length - MAX_PENDING_GRENADES);
  }
};

export const queueGrenadeExplode = (payload: GrenadeExplodePayload) => {
  if (useSceneStore.getState().currentScene !== 'EMBER_PLANET') return;

  pendingGrenadeExplosions.push(payload);
  if (pendingGrenadeExplosions.length > MAX_PENDING_GRENADES) {
    pendingGrenadeExplosions.splice(0, pendingGrenadeExplosions.length - MAX_PENDING_GRENADES);
  }
};

export const queueItemPickup = (payload: ItemPickupPayload) => {
  pendingItemPickups.push(payload);
  if (pendingItemPickups.length > MAX_PENDING_ITEM_PICKUPS) {
    pendingItemPickups.splice(0, pendingItemPickups.length - MAX_PENDING_ITEM_PICKUPS);
  }
};

export const queueItemDebugSpawn = (payload: ItemDebugSpawnPayload) => {
  pendingItemDebugSpawns.push(payload);
  if (pendingItemDebugSpawns.length > MAX_PENDING_ITEM_PICKUPS) {
    pendingItemDebugSpawns.splice(0, pendingItemDebugSpawns.length - MAX_PENDING_ITEM_PICKUPS);
  }
};
