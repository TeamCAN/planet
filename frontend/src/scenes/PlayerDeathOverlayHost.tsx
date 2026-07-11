import { PlayerDeathOverlay } from '@/features/player/death';
import type { SceneType } from './types';

const PLAYER_DEATH_OVERLAY_SCENES = new Set<SceneType>([
  'GAME',
  'PLANET',
  'SNOW',
  'SNOW_PEER_SYNC',
  'INTEGRATED',
]);

interface PlayerDeathOverlayHostProps {
  currentScene: SceneType;
}

export function PlayerDeathOverlayHost({ currentScene }: PlayerDeathOverlayHostProps) {
  if (!PLAYER_DEATH_OVERLAY_SCENES.has(currentScene)) return null;

  return <PlayerDeathOverlay />;
}
