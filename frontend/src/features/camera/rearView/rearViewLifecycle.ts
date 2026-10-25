import { usePlayerDeathStore } from '@/features/player/death/stores/usePlayerDeathStore';
import { useNetworkStore } from '@/features/network/stores/useNetworkStore';
import { useLoadingStore } from '@/features/ui/stores/useLoadingStore';
import { usePlanetReturnStore } from '@/scenes/stores/usePlanetReturnStore';
import { useSceneStore } from '@/scenes/stores/useSceneStore';

export function isRearViewActive(hidden: boolean): boolean {
  const loading = useLoadingStore.getState();
  const network = useNetworkStore.getState();
  return !hidden && useSceneStore.getState().currentScene === 'EMBER_PLANET'
    && loading.isTransitionComplete && !loading.isPlayerPhysicsFrozen && loading.playerSpawnStatus === 'ready'
    && usePlayerDeathStore.getState().status === 'alive' && !usePlayerDeathStore.getState().respawnPending
    && usePlanetReturnStore.getState().phase === 'idle'
    && (!network.roomId || network.connectionState === 'connected');
}

/** Transitions can occur between render frames; always refresh the rear texture on resuming. */
export function subscribeRearViewInvalidation(invalidate: () => void, visibilityTarget: EventTarget = document): () => void {
  const unsubscribers = [
    useLoadingStore.subscribe((state, previous) => {
      if (state.isTransitionComplete !== previous.isTransitionComplete || state.isPlayerPhysicsFrozen !== previous.isPlayerPhysicsFrozen
        || state.playerSpawnStatus !== previous.playerSpawnStatus) invalidate();
    }),
    usePlayerDeathStore.subscribe((state, previous) => {
      if (state.status !== previous.status || state.respawnPending !== previous.respawnPending) invalidate();
    }),
    useNetworkStore.subscribe((state, previous) => {
      if (state.roomId !== previous.roomId || state.playerId !== previous.playerId || state.connectionState !== previous.connectionState) invalidate();
    }),
    usePlanetReturnStore.subscribe((state, previous) => { if (state.phase !== previous.phase) invalidate(); }),
    useSceneStore.subscribe((state, previous) => { if (state.currentScene !== previous.currentScene) invalidate(); }),
  ];
  visibilityTarget.addEventListener('visibilitychange', invalidate);
  return () => {
    unsubscribers.forEach(unsubscribe => unsubscribe());
    visibilityTarget.removeEventListener('visibilitychange', invalidate);
  };
}
