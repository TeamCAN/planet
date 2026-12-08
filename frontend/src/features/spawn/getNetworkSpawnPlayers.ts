import { hasPendingWorldReplacement, pendingPeerRemovals, pendingRemoteTransforms } from '@/features/network/networkEventQueue';
import type { NetworkTransform } from '@/features/network/types';
import { useRemotePlayerStore } from '@/features/player/stores/useRemotePlayerStore';

export function getNetworkSpawnPlayers(): Record<string, NetworkTransform> {
  // The selection scene does not drain network events. A new initial sync
  // replaces the old snapshot, even before the next gameplay frame.
  const players = hasPendingWorldReplacement()
    ? {} as Record<string, NetworkTransform>
    : { ...useRemotePlayerStore.getState().remotePlayers };
  pendingRemoteTransforms.forEach((transform, playerId) => {
    players[playerId] = transform;
  });
  pendingPeerRemovals.forEach((playerId) => {
    delete players[playerId];
  });
  return players;
}
