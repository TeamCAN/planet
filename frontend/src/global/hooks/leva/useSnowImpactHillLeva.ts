import * as THREE from 'three';
import { button, useControls } from 'leva';
import { useMemo, useRef } from 'react';
import { useWorld } from 'koota/react';
import { useNetworkStore } from '@/features/network/usePeerNetwork';
import { useRemotePlayerStore } from '@/features/player/stores/useRemotePlayerStore';
import getPlayerLocation from '@/core/systems/getPlayerLocation';
import { sampleSnowSurfaceRadius, useSnowImpactHillStore } from '@/features/planet/snow';

export const useSnowImpactHillLeva = () => {
  const world = useWorld();
  const localPeerId = useNetworkStore((s) => s.peerId);
  const remotePlayers = useRemotePlayerStore((s) => s.remotePlayers);
  const selectedRef = useRef('local');
  const radiusRef = useRef(8);
  const heightRef = useRef(useSnowImpactHillStore.getState().height);
  const options = useMemo(() => Object.fromEntries([
    ['local', `Local${localPeerId ? `: ${localPeerId.slice(0, 8)}` : ''}`],
    ...Object.keys(remotePlayers).map((id) => [id, `Remote: ${id.slice(0, 8)}`]),
  ]), [localPeerId, remotePlayers]);

  useControls('Snow Impact Hill', {
    player: { value: selectedRef.current, options, onChange: (v: string) => { selectedRef.current = v; } },
    radius: { value: 8, min: 3, max: 20, step: 0.5, onChange: (v: number) => { radiusRef.current = v; } },
    height: {
      value: heightRef.current,
      min: 1,
      max: 60,
      step: 0.5,
      onChange: (v: number) => {
        heightRef.current = v;
        useSnowImpactHillStore.getState().setHeight(v);
      },
    },
    create: button(() => {
      const id = selectedRef.current || 'local';
      if (!id) return;
      const remote = remotePlayers[id];
      const playerPosition = remote ? new THREE.Vector3(remote.position.x, remote.position.y, remote.position.z) : getPlayerLocation(world).clone();
      const surfaceDirection = playerPosition.clone().normalize();
      const surfacePosition = surfaceDirection.multiplyScalar(sampleSnowSurfaceRadius(surfaceDirection));
      useSnowImpactHillStore.getState().addHill(surfacePosition, radiusRef.current);
    }),
    clear: button(() => useSnowImpactHillStore.getState().clear()),
  }, { render: (get) => get('scene') === 'SNOW' || get('scene') === 'PLANET', collapsed: true });
};
