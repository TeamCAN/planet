import { PlayerDeathNetworkBridge, PlayerDeathOverlay } from '@/features/player/death';
import { usePlayerDeathStore } from '@/features/player/death';
import { useNetworkStore } from '@/features/network/stores/useNetworkStore';
import { useSceneStore } from '@/scenes/stores/useSceneStore';
import type { SceneType } from './types';
import { setEntryPlanetMotionTarget, waitForEntryPlanetMotion } from '@/scenes/entry/entryPlanetTransitionState';
import { useSpawnStore } from '@/features/spawn/stores/useSpawnStore';
import { useLoadingStore } from '@/features/ui/stores/useLoadingStore';
import { TRANSITION_MS, useEntryUiStore } from '@/scenes/stores/useEntryUiStore';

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

const waitForAnimationFrame = () => new Promise<void>((resolve) => {
  window.requestAnimationFrame(() => resolve());
});

export function PlayerDeathOverlayHost({ currentScene, lobbyScene = 'PLANET_SELECT' }: PlayerDeathOverlayHostProps) {
  const disconnectAll = useNetworkStore((state) => state.disconnectAll);
  const setCurrentScene = useSceneStore((state) => state.setCurrentScene);
  const markAlive = usePlayerDeathStore((state) => state.markAlive);

  if (!PLAYER_DEATH_OVERLAY_SCENES.has(currentScene)) return null;

  const handleMoveToLobby = async () => {
    const motionVersion = setEntryPlanetMotionTarget('return');
    useEntryUiStore.getState().setPhase('movingToSelect');
    await Promise.all([
      disconnectAll?.(),
      currentScene === 'PLANET'
        ? waitForEntryPlanetMotion(motionVersion)
        : new Promise<void>((resolve) => window.setTimeout(resolve, TRANSITION_MS.planetReturn)),
    ]);
    // Let the resident planet Canvas render and commit its exact return end
    // transform before exposing the selection UI.
    await waitForAnimationFrame();
    useSpawnStore.getState().clearLandingPlan();
    useLoadingStore.getState().setTransitionComplete(false);
    useEntryUiStore.getState().setResourcesReady(false);
    useEntryUiStore.getState().setPhase('idle');
    setCurrentScene(lobbyScene);
    markAlive();
  };

  return (
    <>
      <PlayerDeathNetworkBridge />
      <PlayerDeathOverlay onMoveToLobby={handleMoveToLobby} />
    </>
  );
}
