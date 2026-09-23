import * as THREE from 'three';
import { button, useControls } from 'leva';
import { useMemo } from 'react';
import { useWorld } from 'koota/react';
import { useShallow } from 'zustand/react/shallow';
import { useNetworkStore } from '@/features/network/stores/useNetworkStore';
import { useRemotePlayerStore } from '@/features/player/stores/useRemotePlayerStore';
import getPlayerLocation from '@/core/systems/getPlayerLocation';
import {
  createSnowImpactHillData,
  sampleSnowSurfaceRadius,
  useSnowImpactHillStore,
} from '@/features/planet/snow';

let nextDebugHillId = 1;
const LOCAL_PLAYER_OPTION = '__local__';

export const useSnowImpactHillLeva = () => {
  const world = useWorld();
  const localPeerId = useNetworkStore((s) => s.playerId);
  const requestSnowImpactHillCreate = useNetworkStore((s) => s.requestSnowImpactHillCreate);
  const remotePeerIds = useRemotePlayerStore(useShallow((s) => Object.keys(s.remotePlayers)));
  const options = useMemo(() => Object.fromEntries([
    [`Local${localPeerId ? `: ${localPeerId.slice(0, 8)}` : ''}`, LOCAL_PLAYER_OPTION],
    ...remotePeerIds
      .filter((id) => id !== LOCAL_PLAYER_OPTION && id !== 'local' && id !== localPeerId)
      .map((id, index) => [`Remote ${index + 1}: ${id.slice(0, 8)}`, id]),
  ]), [localPeerId, remotePeerIds]);

  const controls = useControls('Snow Impact Hill', {
    player: { value: LOCAL_PLAYER_OPTION, options },
    score: { value: 50, min: 50, max: 300, step: 25 },
  }, { render: (get) => get('Runtime.scene') === 'SNOW' || get('Runtime.scene') === 'PLANET', collapsed: true }, [options]);
  const player = controls.player as string;
  const sourceScore = controls.score as number;

  useControls('Snow Impact Hill', {
    create: button(() => {
      const id = player || LOCAL_PLAYER_OPTION;
      const remote = useRemotePlayerStore.getState().remotePlayers[id];
      const playerPosition = remote ? new THREE.Vector3(remote.position.x, remote.position.y, remote.position.z) : getPlayerLocation(world).clone();
      const surfaceDirection = playerPosition.clone().normalize();
      const surfacePosition = surfaceDirection.multiplyScalar(sampleSnowSurfaceRadius(surfaceDirection));
      const sourcePeerId = localPeerId;
      const hillId = `${sourcePeerId || 'local'}:debug:${nextDebugHillId++}`;
      const request = {
        id: hillId,
        position: { x: surfacePosition.x, y: surfacePosition.y, z: surfacePosition.z },
        sourceScore,
      };
      if (requestSnowImpactHillCreate) {
        requestSnowImpactHillCreate(request);
      } else {
        useSnowImpactHillStore.getState().addHill(createSnowImpactHillData(
          hillId,
          sourcePeerId || 'local',
          request.position,
          sourceScore,
        ));
      }
    }),
    clear: button(() => useSnowImpactHillStore.getState().clear()),
  }, { render: (get) => get('Runtime.scene') === 'SNOW' || get('Runtime.scene') === 'PLANET', collapsed: true }, [localPeerId, player, requestSnowImpactHillCreate, sourceScore, world]);
};
