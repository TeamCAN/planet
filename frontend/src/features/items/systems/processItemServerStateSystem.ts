import {
  clearPendingItemServerState,
  pendingItemServerState,
} from "@/features/network/networkEventQueue";
import { useItemSpawnStore } from "@/features/items/stores/useItemSpawnStore";
import type { SpawnedItem } from "@/features/items/types";

// 서버 authoritative item:state / sync:initial.items 스냅샷을 store에 반영한다.
export function processItemServerStateSystem() {
  if (!pendingItemServerState) return;

  const items: SpawnedItem[] = pendingItemServerState.map((item) => ({
    id: item.id,
    type: item.itemType,
    position: [item.position.x, item.position.y, item.position.z],
    up: [item.up.x, item.up.y, item.up.z],
    active: item.active,
    respawnAt: null,
    respawnable: false,
  }));

  useItemSpawnStore.getState().setItems(items);
  clearPendingItemServerState();
}
