import { useItemEffectStore } from "@/features/items/stores/useItemEffectStore";
import { pendingItemPickupResultEvents, overflowPickupEffects } from "@/features/network/networkEventQueue";

// item:pickupResult is direct-sent only to the requester's own socket, so every
// event received here belongs to the local player — no role/targetPeerId check needed.
export function processItemPickupResultSystem() {
  // Preserve every approved reward even if a scene transition outlasts the bounded event queue.
  const overflow = [...overflowPickupEffects.entries()]; overflowPickupEffects.clear();
  for (const [type, count] of overflow) {
    for (let i = 0; i < count; i++) useItemEffectStore.getState().applyEffect(type);
  }
  if (pendingItemPickupResultEvents.length === 0) return;

  const results = pendingItemPickupResultEvents.splice(0);
  for (const result of results) {
    useItemEffectStore.getState().applyEffect(result.itemType);
  }
}
