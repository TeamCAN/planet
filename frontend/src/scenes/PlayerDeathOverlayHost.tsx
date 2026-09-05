import { PlayerDeathNetworkBridge, PlayerDeathOverlay } from '@/features/player/death';
import { usePlayerDeathStore } from '@/features/player/death';
import { useNetworkStore } from '@/features/network/stores/useNetworkStore';
import { useSceneStore } from '@/scenes/stores/useSceneStore';
import type { SceneType } from './types';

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
    await disconnectAll?.();
    markAlive();
    setCurrentScene(lobbyScene);
  };

  return (
    <>
      <PlayerDeathNetworkBridge />
      <PlayerDeathOverlay onMoveToLobby={handleMoveToLobby} />
    </>
  );
}
