import * as THREE from 'three';
import { button, useControls } from 'leva';
import { useMemo, useRef } from 'react';
import { useWorld } from 'koota/react';
import { useNetworkStore } from '@/features/network/stores/useNetworkStore';
import { useRemotePlayerStore } from '@/features/player/stores/useRemotePlayerStore';
import getPlayerLocation from '@/core/systems/getPlayerLocation';
import { sampleSnowSurfaceRadius, useSnowImpactHillStore } from '@/features/planet/snow';

let nextDebugHillId = 1;
const LOCAL_PLAYER_OPTION = '__local__';

export const useSnowImpactHillLeva = () => {
  const world = useWorld();
  const localPeerId = useNetworkStore((s) => s.playerId);
  const requestSnowImpactHillCreate = useNetworkStore((s) => s.requestSnowImpactHillCreate);
  const remotePlayers = useRemotePlayerStore((s) => s.remotePlayers);
  const selectedRef = useRef(LOCAL_PLAYER_OPTION);
  const localPeerIdRef = useRef(localPeerId);
  const requestCreateRef = useRef(requestSnowImpactHillCreate);
  const remotePlayersRef = useRef(remotePlayers);
  localPeerIdRef.current = localPeerId;
  requestCreateRef.current = requestSnowImpactHillCreate;
  remotePlayersRef.current = remotePlayers;
  const options = useMemo(() => Object.fromEntries([
    [`Local${localPeerId ? `: ${localPeerId.slice(0, 8)}` : ''}`, LOCAL_PLAYER_OPTION],
    ...Object.keys(remotePlayers)
      .filter((id) => id !== LOCAL_PLAYER_OPTION && id !== 'local' && id !== localPeerId)
      .map((id, index) => [`Remote ${index + 1}: ${id.slice(0, 8)}`, id]),
  ]), [localPeerId, remotePlayers]);

  useControls('Snow Impact Hill', {
    player: { value: selectedRef.current, options, onChange: (v: string) => { selectedRef.current = v; } },
    create: button(() => {
      const id = selectedRef.current || LOCAL_PLAYER_OPTION;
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
  }, { render: (get) => get('Runtime.scene') === 'SNOW' || get('Runtime.scene') === 'PLANET', collapsed: true });
};
