import { useShallow } from 'zustand/react/shallow';
import { useNetworkStore } from '@/features/network/stores/useNetworkStore';
import { useRemotePlayerStore } from '@/features/player/stores/useRemotePlayerStore';
import RemotePlayerRenderer from '@/features/player/RemotePlayerRenderer';
import { StunParticleSystems } from '@/features/graphic/effects/StunParticleSystems';
import { useSceneStore } from '@/scenes/stores/useSceneStore';
import { visibleRemotePeerIds } from './remotePlayerVisibility';
import { useFrame } from '@react-three/fiber';
import { prepareRemotePlayerVisuals } from './prepareRemotePlayerVisuals';

function RemotePlayerEntry({ peerId, active }: { peerId: string; active: boolean }) {
  const transform = useRemotePlayerStore.getState().remotePlayers[peerId];
  if (!transform) return null;

  return <RemotePlayerRenderer peerId={peerId} initialTransform={transform} active={active} />;
}

export default function RemotePlayersRenderer({ gameplayScene, active = true }: { gameplayScene?: string; active?: boolean } = {}) {
  const myPeerId = useNetworkStore((state) => state.playerId);
  const currentScene = useSceneStore(state => state.currentScene);
  const targetScene = gameplayScene ?? currentScene;
  useFrame(() => { if (!active && gameplayScene) prepareRemotePlayerVisuals(); }, 1);
  const remotePeerIds = useRemotePlayerStore(useShallow((state) => (
    visibleRemotePeerIds(state.remotePlayers, targetScene, myPeerId)
  )));

  return <group name="remote-player-visuals" visible={active} userData={{ prepareForGameplay: Boolean(gameplayScene) }}>
    <StunParticleSystems />
    {remotePeerIds.map((peerId) => <RemotePlayerEntry key={peerId} peerId={peerId} active={active} />)}
  </group>;
}
