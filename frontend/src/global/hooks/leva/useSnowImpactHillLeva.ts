import * as THREE from 'three';
import { button, useControls } from 'leva';
import { useMemo, useRef } from 'react';
import { useWorld } from 'koota/react';
import { useNetworkStore } from '@/features/network/usePeerNetwork';
import { useRemotePlayerStore } from '@/features/player/stores/useRemotePlayerStore';
import getPlayerLocation from '@/core/systems/getPlayerLocation';
import { sampleSnowSurfaceRadius, useSnowImpactHillStore } from '@/features/planet/snow';

let nextDebugHillId = 1;

export const useSnowImpactHillLeva = () => {
  const world = useWorld();
  const localPeerId = useNetworkStore((s) => s.peerId);
  const requestSnowImpactHillCreate = useNetworkStore((s) => s.requestSnowImpactHillCreate);
  const remotePlayers = useRemotePlayerStore((s) => s.remotePlayers);
  const selectedRef = useRef('local');
  const localPeerIdRef = useRef(localPeerId);
  const requestCreateRef = useRef(requestSnowImpactHillCreate);
  const remotePlayersRef = useRef(remotePlayers);
  localPeerIdRef.current = localPeerId;
  requestCreateRef.current = requestSnowImpactHillCreate;
  remotePlayersRef.current = remotePlayers;
  const options = useMemo(() => Object.fromEntries([
    ['local', `Local${localPeerId ? `: ${localPeerId.slice(0, 8)}` : ''}`],
    ...Object.keys(remotePlayers).map((id) => [id, `Remote: ${id.slice(0, 8)}`]),
  ]), [localPeerId, remotePlayers]);

  useControls('Snow Impact Hill', {
    player: { value: selectedRef.current, options, onChange: (v: string) => { selectedRef.current = v; } },
    create: button(() => {
      const id = selectedRef.current || 'local';
      if (!id) return;
      const remote = remotePlayersRef.current[id];
      const playerPosition = remote ? new THREE.Vector3(remote.position.x, remote.position.y, remote.position.z) : getPlayerLocation(world).clone();
      const surfaceDirection = playerPosition.clone().normalize();
      const surfacePosition = surfaceDirection.multiplyScalar(sampleSnowSurfaceRadius(surfaceDirection));
      const sourcePeerId = localPeerIdRef.current;
      const hillId = `${sourcePeerId || 'local'}:debug:${nextDebugHillId++}`;
      requestCreateRef.current?.({
        id: hillId,
        position: { x: surfacePosition.x, y: surfacePosition.y, z: surfacePosition.z },
      });
    }),
    clear: button(() => useSnowImpactHillStore.getState().clear()),
  }, { render: (get) => get('scene') === 'SNOW' || get('scene') === 'PLANET', collapsed: true });
};
