import { pendingPlayerDamages } from "@/features/network/networkEventQueue";
import { usePlayerDeathStore } from "@/features/player/death/stores/usePlayerDeathStore";
import { usePlayerStatsStore } from "@/features/player/stores/usePlayerStatsStore";

// The dedicated server owns contact damage and resulting health.
export function processPlayerDamageSystem() {
  const events = pendingPlayerDamages.splice(0);
  for (const { hp, damage, initialSync, maxHealth = 100, healthRevision } of events) {
    if (!Number.isFinite(maxHealth) || maxHealth < 100 || maxHealth > 200 || !Number.isFinite(hp) || hp < 0 || hp > maxHealth) continue;
    const previousRevision = usePlayerStatsStore.getState().serverHealthRevision;
    if (healthRevision !== undefined && healthRevision >= 0 && healthRevision < previousRevision) continue;
    usePlayerStatsStore.setState({ health: hp, maxHealth,
      serverHealthRevision: healthRevision !== undefined && healthRevision >= 0 ? healthRevision : previousRevision });
    if (hp === 0) usePlayerDeathStore.getState().triggerDeath("combat");
    else if (damage === 0 && hp === maxHealth) {
      // A new membership can have fresh server health even when the old client died before disconnecting.
      if (initialSync && usePlayerDeathStore.getState().status === "dead") {
        usePlayerDeathStore.setState({ respawnPending: true });
      }
      usePlayerDeathStore.getState().approveRespawn();
    }
  }
}
