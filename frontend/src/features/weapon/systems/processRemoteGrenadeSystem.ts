import { pendingGrenadeThrows } from "@/features/network/networkEventQueue";
import { useNetworkStore } from "@/features/network/stores/useNetworkStore";
import { useGrenadeStore } from "@/features/weapon/stores/useGrenadeStore";

export function processRemoteGrenadeSystem() {
  if (pendingGrenadeThrows.length === 0) return;
  const payloads = pendingGrenadeThrows.splice(0);
  const mine = useNetworkStore.getState().playerId;
  const now = performance.now();

  payloads.forEach((payload) => {
    if (payload.ownerPeerId && payload.ownerPeerId === mine) return;
    const networkAgeMs = Math.max(0, Date.now() - payload.firedAt);
    useGrenadeStore.getState().addGrenade({
      grenadeId: payload.grenadeId,
      ownerPeerId: payload.ownerPeerId,
      throwableId: payload.throwableId,
      position: payload.position,
      velocity: payload.velocity,
      remainingFuseMs: Math.max(0, payload.remainingFuseMs - networkAgeMs),
      spawnedAt: now,
      isRemote: true,
    });
  });
}
