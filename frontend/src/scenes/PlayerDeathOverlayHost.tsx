import { PlayerDeathNetworkBridge, PlayerDeathOverlay } from '@/features/player/death';
import { usePlayerDeathStore } from '@/features/player/death';
import { useNetworkStore } from '@/features/network/stores/useNetworkStore';
import { useSceneStore } from '@/scenes/stores/useSceneStore';
import type { SceneType } from './types';
import { setEntryPlanetMotionTarget } from '@/scenes/entry/entryPlanetTransitionState';
import { useSpawnStore } from '@/features/spawn/stores/useSpawnStore';
import { useLoadingStore } from '@/features/ui/stores/useLoadingStore';
import { useEntryUiStore } from '@/scenes/stores/useEntryUiStore';
import { PlayerSpawnFailureOverlay } from '@/features/spawn/PlayerSpawnFailureOverlay';

import { coverPlanetReturn, usePlanetReturnStore } from '@/scenes/stores/usePlanetReturnStore';

const PLAYER_DEATH_OVERLAY_SCENES = new Set<SceneType>([
  'GAME',
  'PLANET',
  'SNOW',
  'EMBER_PLANET',
  'INTEGRATED',
]);

interface PlayerDeathOverlayHostProps {
  currentScene: SceneType;
  lobbyScene?: SceneType;
}

export function PlayerDeathOverlayHost({ currentScene, lobbyScene = 'PLANET_SELECT' }: PlayerDeathOverlayHostProps) {
  const disconnectAll = useNetworkStore((state) => state.disconnectAll);
  const setCurrentScene = useSceneStore((state) => state.setCurrentScene);
  const markAlive = usePlayerDeathStore((state) => state.markAlive);

  if (!PLAYER_DEATH_OVERLAY_SCENES.has(currentScene)) return null;

  const handleMoveToLobby = async () => {
    try {
      await coverPlanetReturn();
      await disconnectAll?.();
      // Reset gameplay only after it is fully covered. The resident Canvas can
      // prepare its selection camera, snow LOD and next spawn without flashing.
      useSpawnStore.getState().clearLandingPlan();
      useLoadingStore.getState().setTransitionComplete(false);
      useEntryUiStore.getState().setResourcesReady(false);
      useEntryUiStore.getState().setPhase('idle');
      setEntryPlanetMotionTarget('select');
      setCurrentScene(lobbyScene);
      markAlive();
    } catch (error) {
      usePlanetReturnStore.setState({ phase: 'idle' });
      throw error;
    }
  };

  return (
    <>
      <PlayerDeathNetworkBridge />
      <PlayerDeathOverlay onMoveToLobby={handleMoveToLobby} />
      <PlayerSpawnFailureOverlay onExit={handleMoveToLobby} />
    </>
  );
}
