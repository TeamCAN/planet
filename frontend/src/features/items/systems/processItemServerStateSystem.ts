import {
  clearPendingItemServerState,
  pendingItemServerState,
} from "@/features/network/networkEventQueue";
import { useItemSpawnStore } from "@/features/items/stores/useItemSpawnStore";
import type { SpawnedItem } from "@/features/items/types";

// 서버 authoritative item:state / sync:initial.items 스냅샷을 store에 반영한다.
export function processItemServerStateSystem() {
  if (!pendingItemServerState) return;

  const current = useItemSpawnStore.getState().items;
  const existing = new Map(current.map(item => [item.id, item]));
  const items: SpawnedItem[] = pendingItemServerState.map((item) => {
    const previous = existing.get(item.id);
    if (previous && previous.type === item.itemType && previous.active === item.active
      && previous.position[0] === item.position.x && previous.position[1] === item.position.y && previous.position[2] === item.position.z
      && previous.up[0] === item.up.x && previous.up[1] === item.up.y && previous.up[2] === item.up.z
      && previous.respawnAt === null && previous.respawnable === false) return previous;
    return {
      id: item.id,
      type: item.itemType,
      position: [item.position.x, item.position.y, item.position.z],
      up: [item.up.x, item.up.y, item.up.z],
      active: item.active,
      respawnAt: null,
      respawnable: false,
    };
  });

  if (items.length !== current.length || items.some((item, index) => item !== current[index])) useItemSpawnStore.getState().setItems(items);
  clearPendingItemServerState();
}
