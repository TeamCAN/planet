import { usePlayerDeathStore } from '@/features/player/death/stores/usePlayerDeathStore';
import { useNetworkStore } from '@/features/network/stores/useNetworkStore';
import { useSceneStore } from '@/scenes/stores/useSceneStore';
import { usePlayerHitStore } from './usePlayerHitStore';
import { useRemotePlayerStore } from '../stores/useRemotePlayerStore';
import { useDamageFeedbackStore } from './useDamageFeedbackStore';

/** Scoped to the mounted combat HUD so scene changes and HUD removal cannot retain old hits. */
export function subscribeDamageFeedbackResets(): () => void {
  const clear = () => {
    useDamageFeedbackStore.getState().clear();
    usePlayerHitStore.getState().clear();
  };
  clear();
  const unsubscribeDeath = usePlayerDeathStore.subscribe((state, previous) => {
    if (state.status !== previous.status || state.respawnPending !== previous.respawnPending) clear();
  });
  const unsubscribeScene = useSceneStore.subscribe((state, previous) => {
    if (state.currentScene !== previous.currentScene) clear();
  });
  const unsubscribeNetwork = useNetworkStore.subscribe((state, previous) => {
    if (state.roomId !== previous.roomId || state.playerId !== previous.playerId
      || state.connectionState !== previous.connectionState) clear();
  });
  const unsubscribeRemote = useRemotePlayerStore.subscribe((state, previous) => {
    for (const id of Object.keys(usePlayerHitStore.getState().hits)) {
      if ((previous.remotePlayers[id] && !state.remotePlayers[id])
        || (state.remotePlayers[id] && state.remotePlayers[id].scene !== 'EMBER_PLANET')
        || (previous.remoteHealth[id] && !state.remoteHealth[id])) usePlayerHitStore.getState().remove(id);
    }
  });
  return () => {
    unsubscribeRemote();
    unsubscribeDeath();
    unsubscribeScene();
    unsubscribeNetwork();
    clear();
  };
}
