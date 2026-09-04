import * as THREE from 'three';
import { button, useControls } from 'leva';
import { useMemo } from 'react';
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
  const options = useMemo(() => Object.fromEntries([
    [`Local${localPeerId ? `: ${localPeerId.slice(0, 8)}` : ''}`, LOCAL_PLAYER_OPTION],
    ...Object.keys(remotePlayers)
      .filter((id) => id !== LOCAL_PLAYER_OPTION && id !== 'local' && id !== localPeerId)
      .map((id, index) => [`Remote ${index + 1}: ${id.slice(0, 8)}`, id]),
  ]), [localPeerId, remotePlayers]);

  const controls = useControls('Snow Impact Hill', {
    player: { value: LOCAL_PLAYER_OPTION, options },
  }, { render: (get) => get('Runtime.scene') === 'SNOW' || get('Runtime.scene') === 'PLANET', collapsed: true }, [options]);
  const player = controls.player as string;

  useControls('Snow Impact Hill', {
    create: button(() => {
      const id = player || LOCAL_PLAYER_OPTION;
      const remote = remotePlayers[id];
      const playerPosition = remote ? new THREE.Vector3(remote.position.x, remote.position.y, remote.position.z) : getPlayerLocation(world).clone();
      const surfaceDirection = playerPosition.clone().normalize();
      const surfacePosition = surfaceDirection.multiplyScalar(sampleSnowSurfaceRadius(surfaceDirection));
      const sourcePeerId = localPeerId;
      const hillId = `${sourcePeerId || 'local'}:debug:${nextDebugHillId++}`;
      requestSnowImpactHillCreate?.({
        id: hillId,
        position: { x: surfacePosition.x, y: surfacePosition.y, z: surfacePosition.z },
      });
    }),
    clear: button(() => useSnowImpactHillStore.getState().clear()),
  }, { render: (get) => get('Runtime.scene') === 'SNOW' || get('Runtime.scene') === 'PLANET', collapsed: true }, [localPeerId, player, remotePlayers, requestSnowImpactHillCreate, world]);
};
