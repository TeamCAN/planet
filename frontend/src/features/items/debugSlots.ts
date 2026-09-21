import * as THREE from 'three';
import type { World } from 'koota';
import { IsPlayer } from '@/core/traits/IsPlayer';
import { CharacterRef } from '@/core/traits/CharacterRef';
import { useNetworkStore } from '@/features/network/stores/useNetworkStore';
import { ITEM_SPAWN } from './constants';
import { useItemSpawnStore } from './stores/useItemSpawnStore';
import type { ItemSlot, ItemType } from './types';

// 고정 슬롯(itemSlots.ts)과 구분하기 위한 접두사. id에 발행자까지 넣어 방 안에서 유일하게 만든다.
export const DEBUG_SLOT_PREFIX = 'debug:';

const DEBUG_SPAWN_DISTANCE = 6;

const _position = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _target = new THREE.Vector3();

let nextDebugSlotId = 1;

/**
 * 플레이어 정면에 아이템 하나를 즉시 띄운다 (Leva 디버그용).
 *
 * 고정 슬롯은 좌표를 각자 계산하지만 디버그 아이템은 그럴 수 없으므로 위치까지 방에 알린다.
 * 받은 쪽도 같은 id의 슬롯을 갖게 되므로, 이후 획득/리스폰은 일반 아이템과 완전히 같은 경로를 탄다.
 * 서버에 보관하지는 않아서 나중에 접속한 사람에게는 보이지 않는다.
 *
 * 반환값은 만들어진 슬롯, 플레이어를 못 찾으면 null.
 */
export function spawnDebugItemInFront(world: World, type: ItemType): ItemSlot | null {
  let found = false;
  world.query(IsPlayer, CharacterRef).updateEach(([, controller]) => {
    _position.copy(controller.position);
    _forward.copy(controller.planarForward);
    found = true;
  });
  if (!found) return null;

  // 정면으로 조금 간 지점을 행성 표면 높이로 되돌린다.
  const surfaceRadius = _position.length() + ITEM_SPAWN.floatHeight;
  _target.copy(_position).addScaledVector(_forward, DEBUG_SPAWN_DISTANCE).normalize();

  const { playerId, syncItemDebugSpawn } = useNetworkStore.getState();
  const slot: ItemSlot = {
    id: `${DEBUG_SLOT_PREFIX}${playerId || 'local'}:${nextDebugSlotId++}`,
    type,
    position: [
      _target.x * surfaceRadius,
      _target.y * surfaceRadius,
      _target.z * surfaceRadius,
    ],
    up: [_target.x, _target.y, _target.z],
  };

  useItemSpawnStore.getState().addDebugSlot(slot);
  syncItemDebugSpawn?.({
    slotId: slot.id,
    itemType: slot.type,
    position: { x: slot.position[0], y: slot.position[1], z: slot.position[2] },
    up: { x: slot.up[0], y: slot.up[1], z: slot.up[2] },
  });

  return slot;
}
