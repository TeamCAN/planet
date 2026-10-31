import { pendingPeerRemovals, pendingRemoteTransforms } from '@/features/network/networkEventQueue';
import { useRemotePlayerStore } from './stores/useRemotePlayerStore';

/** Stage received models after the physics step without consuming gameplay events. */
export function prepareRemotePlayerVisuals(): void {
  const store = useRemotePlayerStore.getState();
  for (const id of pendingPeerRemovals) {
    if (store.remotePlayers[id]) store.removeRemotePlayer(id);
  }
  if (pendingRemoteTransforms.size === 0) return;
  const transforms = new Map([...pendingRemoteTransforms].filter(([id]) => !pendingPeerRemovals.has(id)));
  store.updateRemotePlayers(transforms);
}
