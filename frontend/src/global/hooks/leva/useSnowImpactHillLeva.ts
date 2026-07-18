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
  const syncSnowImpactHill = useNetworkStore((s) => s.syncSnowImpactHill);
  const remotePlayers = useRemotePlayerStore((s) => s.remotePlayers);
  const selectedRef = useRef('local');
  const radiusRef = useRef(8);
  const heightRef = useRef(useSnowImpactHillStore.getState().height);
  const localPeerIdRef = useRef(localPeerId);
  const syncSnowImpactHillRef = useRef(syncSnowImpactHill);
  const remotePlayersRef = useRef(remotePlayers);
  localPeerIdRef.current = localPeerId;
  syncSnowImpactHillRef.current = syncSnowImpactHill;
  remotePlayersRef.current = remotePlayers;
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
      const remote = remotePlayersRef.current[id];
      const playerPosition = remote ? new THREE.Vector3(remote.position.x, remote.position.y, remote.position.z) : getPlayerLocation(world).clone();
      const surfaceDirection = playerPosition.clone().normalize();
      const surfacePosition = surfaceDirection.multiplyScalar(sampleSnowSurfaceRadius(surfaceDirection));
      const sourcePeerId = localPeerIdRef.current;
      const hillId = `${sourcePeerId || 'local'}:${Date.now()}:${Math.random().toString(36).slice(2)}`;
      useSnowImpactHillStore.getState().addHill(surfacePosition, radiusRef.current, hillId);
      syncSnowImpactHillRef.current?.({
        id: hillId,
        position: { x: surfacePosition.x, y: surfacePosition.y, z: surfacePosition.z },
        radius: radiusRef.current,
        sourcePeerId,
      });
    }),
    clear: button(() => useSnowImpactHillStore.getState().clear()),
  }, { render: (get) => get('scene') === 'SNOW' || get('scene') === 'PLANET', collapsed: true });
};
