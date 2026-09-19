import { useShallow } from 'zustand/react/shallow';
import { useNetworkStore } from '@/features/network/stores/useNetworkStore';
import { useRemotePlayerStore } from '@/features/player/stores/useRemotePlayerStore';
import RemotePlayerRenderer from '@/features/player/RemotePlayerRenderer';
import { StunParticleSystems } from '@/features/graphic/effects/StunParticleSystems';

function RemotePlayerEntry({ peerId }: { peerId: string }) {
  const transform = useRemotePlayerStore.getState().remotePlayers[peerId];
  if (!transform) return null;

  return <RemotePlayerRenderer peerId={peerId} initialTransform={transform} />;
}

export default function RemotePlayersRenderer() {
  const myPeerId = useNetworkStore((state) => state.playerId);
  const remotePeerIds = useRemotePlayerStore(useShallow((state) => (
    Object.keys(state.remotePlayers).filter((peerId) => peerId !== myPeerId)
  )));

  return <>
    <StunParticleSystems />
    {remotePeerIds.map((peerId) => <RemotePlayerEntry key={peerId} peerId={peerId} />)}
  </>;
}
