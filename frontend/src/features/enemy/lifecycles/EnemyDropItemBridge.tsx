import { restoreServerSnapshots } from "@/features/network/networkEventQueue";
import { useEffect, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useWorld } from "koota/react";
import * as THREE from "three";
import { CharacterRef } from "@/core/traits/CharacterRef";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { ITEM_PICKUP_RADIUS } from "@/features/items/constants";
import { DropItemInstances } from "@/features/items/components/DropItemInstances";
import { useItemSpawnStore } from "@/features/items/stores/useItemSpawnStore";
import { processItemPickupResultSystem } from "@/features/items/systems/processItemPickupResultSystem";
import { processItemServerStateSystem } from "@/features/items/systems/processItemServerStateSystem";
import { useNetworkStore } from "@/features/network/stores/useNetworkStore";
import { useProgressionStore } from '@/features/progression/useProgressionStore';
import { usePlayerStatsStore } from '@/features/player/stores/usePlayerStatsStore';
import type { SpawnedItem } from '@/features/items/types';

const _playerPos = new THREE.Vector3();
const _itemPos = new THREE.Vector3();

// The server may reject a request if its transform is briefly stale relative to the client's,
// or two players race for the same item. Retrying on a short interval (rather than locking the
// id forever after one request) avoids a permanently stuck pickup.
const PICKUP_RETRY_INTERVAL_MS = 500;

export function EnemyDropItemBridge() {
  const world = useWorld();
  const nextRetryAtRef = useRef(new Map<string, number>());
  const previousItems = useRef<SpawnedItem[] | null>(null);

  useEffect(() => {
    restoreServerSnapshots();
    const retry = nextRetryAtRef.current;
    return () => {
      retry.clear();
      useItemSpawnStore.getState().reset();
    };
  }, []);

  useFrame(() => {
    processItemServerStateSystem();
    processItemPickupResultSystem();

    const { requestItemPickup } = useNetworkStore.getState();
    const nextRetryAt = nextRetryAtRef.current;
    const currentItems = useItemSpawnStore.getState().items;
    if (previousItems.current !== currentItems) {
      previousItems.current = currentItems;
      if (nextRetryAt.size > 0) {
        const currentItemIds = new Set(currentItems.map(item => item.id));
        for (const itemId of nextRetryAt.keys()) if (!currentItemIds.has(itemId)) nextRetryAt.delete(itemId);
      }
    }
    if (currentItems.length === 0) return;

    let playerFound = false;
    world.query(IsPlayer, CharacterRef).updateEach(([, character]) => {
      _playerPos.set(character.position.x, character.position.y, character.position.z);
      playerFound = true;
    });
    if (!playerFound) return;

    const now = performance.now();
    const stats = usePlayerStatsStore.getState();
    const grenadeStock = useProgressionStore.getState().snapshot.stats;

    currentItems.forEach(item => {
      // 체력이 가득하면 서버가 회복 아이템을 내주지 않으므로 요청도 보내지 않는다.
      // 수류탄 팩도 주머니가 가득하면 남겨 둔다.
      const wanted = item.type === "HEALTH_PACK"
        ? stats.health < stats.maxHealth
        : item.type === "GRENADE_PACK"
          ? grenadeStock.grenades < grenadeStock.maxGrenades
          : item.type === "DUMMY_DROP" || item.type === "DUMMY_DROP_ELITE";
      if (!item.active || !wanted) {
        nextRetryAt.delete(item.id);
        return;
      }

      _itemPos.set(item.position[0], item.position[1], item.position[2]);
      const pickupRadius = item.type.startsWith('DUMMY_DROP') ? grenadeStock.pickupRadius : ITEM_PICKUP_RADIUS;
      if (_playerPos.distanceToSquared(_itemPos) > pickupRadius * pickupRadius) {
        nextRetryAt.delete(item.id);
        return;
      }

      const retryAt = nextRetryAt.get(item.id);
      if (retryAt !== undefined && now < retryAt) return;

      nextRetryAt.set(item.id, now + PICKUP_RETRY_INTERVAL_MS);
      requestItemPickup?.({
        itemId: item.id,
        position: { x: _playerPos.x, y: _playerPos.y, z: _playerPos.z },
        requestedAt: Date.now(),
      });
    });
  });

  return <DropItemInstances />;
}
