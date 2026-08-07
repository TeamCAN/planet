import * as THREE from 'three';
import { button, useControls } from 'leva';
import { useMemo, useRef } from 'react';
import { useWorld } from 'koota/react';
import { useNetworkStore } from '@/features/network/stores/useNetworkStore';
import { useRemotePlayerStore } from '@/features/player/stores/useRemotePlayerStore';
import { useRemoteSnowballStore } from '@/features/snowball/stores/useRemoteSnowballStore';
import getPlayerLocation from '@/core/systems/getPlayerLocation';
import { SnowballRef } from '@/core/traits/SnowballRef';
import { snowballSettings } from '@/features/snowball/constants';
import { getSnowImpactHillRadius, sampleSnowSurfaceRadius, useSnowImpactHillStore } from '@/features/planet/snow';

const LOCAL_PLAYER_OPTION = '__local__';

export const useSnowImpactHillLeva = () => {
  const world = useWorld();
  const localPeerId = useNetworkStore((s) => s.playerId);
  const syncSnowImpactHill = useNetworkStore((s) => s.syncSnowImpactHill);
  const remotePlayers = useRemotePlayerStore((s) => s.remotePlayers);
  const remoteSnowballs = useRemoteSnowballStore((s) => s.snowballs);
  const selectedRef = useRef(LOCAL_PLAYER_OPTION);
  const localPeerIdRef = useRef(localPeerId);
  const syncSnowImpactHillRef = useRef(syncSnowImpactHill);
  const remotePlayersRef = useRef(remotePlayers);
  const remoteSnowballsRef = useRef(remoteSnowballs);
  localPeerIdRef.current = localPeerId;
  syncSnowImpactHillRef.current = syncSnowImpactHill;
  remotePlayersRef.current = remotePlayers;
  remoteSnowballsRef.current = remoteSnowballs;
  const options = useMemo(() => Object.fromEntries([
    [`Local${localPeerId ? `: ${localPeerId.slice(0, 8)}` : ''}`, LOCAL_PLAYER_OPTION],
    ...Object.keys(remotePlayers)
      .filter((id) => id !== LOCAL_PLAYER_OPTION && id !== 'local' && id !== localPeerId)
      .map((id, index) => [`Remote ${index + 1}: ${id.slice(0, 8)}`, id]),
  ]), [localPeerId, remotePlayers]);

  useControls('Snow Impact Hill', {
    target: { value: selectedRef.current, options, onChange: (v: string) => { selectedRef.current = v; } },
    create: button(() => {
      const id = selectedRef.current || LOCAL_PLAYER_OPTION;
      if (!id) return;
      const remote = remotePlayersRef.current[id];
      let snowballRadius = id === LOCAL_PLAYER_OPTION
        ? snowballSettings.initialRadius
        : remoteSnowballsRef.current[id]?.radius ?? snowballSettings.initialRadius;
      if (id === LOCAL_PLAYER_OPTION) {
        world.query(SnowballRef).updateEach(([snowball]) => {
          snowballRadius = snowball.radius;
        });
      }
      const hillRadius = getSnowImpactHillRadius(snowballRadius);
      const playerPosition = remote ? new THREE.Vector3(remote.position.x, remote.position.y, remote.position.z) : getPlayerLocation(world).clone();
      const surfaceDirection = playerPosition.clone().normalize();
      const surfacePosition = surfaceDirection.multiplyScalar(sampleSnowSurfaceRadius(surfaceDirection));
      const sourcePeerId = localPeerIdRef.current;
      const hillId = `${sourcePeerId || 'local'}:${Date.now()}:${Math.random().toString(36).slice(2)}`;
      useSnowImpactHillStore.getState().addHill(surfacePosition, hillRadius, hillId);
      syncSnowImpactHillRef.current?.({
        id: hillId,
        position: { x: surfacePosition.x, y: surfacePosition.y, z: surfacePosition.z },
        radius: hillRadius,
        sourcePeerId,
      });
    }),
    clear: button(() => useSnowImpactHillStore.getState().clear()),
  }, { render: (get) => get('scene') === 'SNOW' || get('scene') === 'PLANET', collapsed: true });
};
