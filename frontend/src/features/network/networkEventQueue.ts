import { queueSlimeFragments } from "@/features/enemy/slimeFragmentEvents";
import type { EnemyHitServerEvent } from "./types";
import type { ItemType } from "@/features/items/types";
import { PickupReceipts, type HitscanResult } from "./combatProtocol";
import type {
  EnemyServerState,
  EnemyDeathServerEvent,
  GrenadeExplodePayload,
  ItemDebugSpawnPayload,
  ItemPickupPayload,
  GrenadeThrowPayload,
  ItemPickupResultServerEvent,
  ItemServerState,
  NetworkTransform,
  PlayerDamagePayload,
  SnowballSyncPayload,
  SnowballImpactPayload,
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
export const pendingSnowballImpacts: Array<SnowballImpactPayload & { senderId: string }> = [];
let pendingWorldReplacement = false;
export const hasPendingWorldReplacement = () => pendingWorldReplacement;
export const queueWorldReplacement = () => {
  pendingWorldReplacement = true;
  pendingRemoteTransforms.clear(); pendingRemoteSnowballs.clear();
  pendingSnowballImpacts.length = 0;
  pendingNameTags.clear(); pendingPeerRemovals.clear();
};
export const consumeWorldReplacement = () => {
  const replace = pendingWorldReplacement;
  pendingWorldReplacement = false;
  return replace;
};
export const pendingWeaponFires: WeaponFirePayload[] = [];
export const pendingHitscanResults: HitscanResult[] = [];
export const pickupReceipts = new PickupReceipts();
export const latestEnemyHits = new Map<string, EnemyHitServerEvent>();
export function queueEnemyHitEvent(event: EnemyHitServerEvent) {
  if ((latestEnemyHits.get(event.id)?.hitSequence ?? 0) >= event.hitSequence) return;
  latestEnemyHits.set(event.id, event);
  if (latestEnemyHits.size > 512) latestEnemyHits.delete(latestEnemyHits.keys().next().value!);
  if (useSceneStore.getState().currentScene !== 'EMBER_PLANET') return;
  queueSlimeFragments({ position: event.position, direction: event.direction,
    elite: event.isElite, weapon: event.weapon, killed: event.killed });
}
export const latestEnemySnapshots = new Map<string, EnemyServerState>();
let latestItems: ItemServerState[] = [];
export const restoreServerSnapshots = () => {
  pendingEnemyServerState = [...latestEnemySnapshots.values()];
  pendingItemServerState = latestItems;
};
export const resetServerSnapshots = () => {
  pendingWorldReplacement = false;
  pendingItemPickups.length = 0; pendingItemDebugSpawns.length = 0;
  pendingSnowballImpacts.length = 0;
  latestEnemyHits.clear();
  latestEnemySnapshots.clear(); latestItems = [];
  pendingEnemyServerState = null; pendingItemServerState = null;
  pendingEnemyDeaths.length = 0; pendingHitscanResults.length = 0; pickupReceipts.clear();
  pendingItemPickupResultEvents.length = 0; overflowPickupEffects.clear();
};
export const pendingEnemyDeaths: EnemyDeathServerEvent[] = [];
export let pendingEnemyServerState: EnemyServerState[] | null = null;
export let pendingItemServerState: ItemServerState[] | null = null;
export const overflowPickupEffects = new Map<ItemType, number>();
export const pendingItemPickupResultEvents: ItemPickupResultServerEvent[] = [];
export const pendingPlayerDamages: PlayerDamagePayload[] = [];
export const pendingGrenadeThrows: GrenadeThrowPayload[] = [];
export const pendingGrenadeExplosions: GrenadeExplodePayload[] = [];
export const pendingNameTags = new Map<string, NameTagSyncPayload>();
export const pendingPeerRemovals = new Set<string>();
export const pendingItemPickups: ItemPickupPayload[] = [];
export const pendingItemDebugSpawns: ItemDebugSpawnPayload[] = [];

const MAX_PENDING_ITEM_PICKUPS = 200;
const MAX_PENDING_WEAPON_FIRES = 200;
const MAX_PENDING_ENEMY_DEATHS = 200;
const MAX_PENDING_ITEM_PICKUP_RESULT_EVENTS = 200;
const MAX_PENDING_PLAYER_DAMAGES = 200;
const MAX_PENDING_GRENADES = 100;

export const queueWeaponFire = (payload: WeaponFirePayload) => {
  if (useSceneStore.getState().currentScene !== 'EMBER_PLANET') return;

  pendingWeaponFires.push(payload);
  if (pendingWeaponFires.length > MAX_PENDING_WEAPON_FIRES) {
    pendingWeaponFires.splice(0, pendingWeaponFires.length - MAX_PENDING_WEAPON_FIRES);
  }
};

export const queueEnemyServerState = (enemies: EnemyServerState[]) => {
  // enemy snapshot is the room's authoritative state, not a one-shot effect —
  // must not be dropped by a scene check or it can be lost permanently (e.g. joining
  // a room from another scene before switching to EMBER_PLANET).
  latestEnemySnapshots.clear();
  enemies.forEach(enemy => latestEnemySnapshots.set(enemy.id, enemy));
  pendingEnemyServerState = enemies;
};

export const queueEnemyDeathEvent = (payload: EnemyDeathServerEvent) => {
  latestEnemySnapshots.delete(payload.id);
  if (pendingEnemyServerState) pendingEnemyServerState = pendingEnemyServerState.filter(enemy => enemy.id !== payload.id);
  pendingEnemyDeaths.push(payload);
  if (pendingEnemyDeaths.length > MAX_PENDING_ENEMY_DEATHS) {
    pendingEnemyDeaths.splice(0, pendingEnemyDeaths.length - MAX_PENDING_ENEMY_DEATHS);
  }
};

export const clearPendingEnemyServerState = () => {
  pendingEnemyServerState = null;
};

export const queueItemServerState = (items: ItemServerState[]) => {
  // item snapshot is the room's authoritative state, not a one-shot effect — see queueEnemyServerState.
  latestItems = items;
  pendingItemServerState = items;
};

export const clearPendingItemServerState = () => {
  pendingItemServerState = null;
};

export const queueItemPickupResultEvent = (payload: ItemPickupResultServerEvent) => {
  if (!pickupReceipts.accept(payload.itemId)) return;
  pendingItemPickupResultEvents.push(payload);
  if (pendingItemPickupResultEvents.length > MAX_PENDING_ITEM_PICKUP_RESULT_EVENTS) {
    const oldest = pendingItemPickupResultEvents.shift()!;
    overflowPickupEffects.set(oldest.itemType, (overflowPickupEffects.get(oldest.itemType) ?? 0) + 1);
  }
};

export const queuePlayerDamage = (payload: PlayerDamagePayload) => {
  pendingPlayerDamages.push(payload);
  if (pendingPlayerDamages.length > MAX_PENDING_PLAYER_DAMAGES) {
    pendingPlayerDamages.splice(0, pendingPlayerDamages.length - MAX_PENDING_PLAYER_DAMAGES);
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
