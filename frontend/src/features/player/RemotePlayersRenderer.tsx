import { useShallow } from 'zustand/react/shallow';
import { useNetworkStore } from '@/features/network/stores/useNetworkStore';
import { useRemotePlayerStore } from '@/features/player/stores/useRemotePlayerStore';
import RemotePlayerRenderer from '@/features/player/RemotePlayerRenderer';
import { StunParticleSystems } from '@/features/graphic/effects/StunParticleSystems';
import { useSceneStore } from '@/scenes/stores/useSceneStore';
import { visibleRemotePeerIds } from './remotePlayerVisibility';

function RemotePlayerEntry({ peerId }: { peerId: string }) {
  const transform = useRemotePlayerStore.getState().remotePlayers[peerId];
  if (!transform) return null;

  return <RemotePlayerRenderer peerId={peerId} initialTransform={transform} />;
}

export default function RemotePlayersRenderer() {
  const myPeerId = useNetworkStore((state) => state.playerId);
  const currentScene = useSceneStore(state => state.currentScene);
  const remotePeerIds = useRemotePlayerStore(useShallow((state) => (
    visibleRemotePeerIds(state.remotePlayers, currentScene, myPeerId)
  )));

  return <>
    <StunParticleSystems />
    {remotePeerIds.map((peerId) => <RemotePlayerEntry key={peerId} peerId={peerId} />)}
  </>;
}
