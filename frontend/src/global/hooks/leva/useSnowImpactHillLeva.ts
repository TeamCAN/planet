import * as THREE from 'three';
import { button, useControls } from 'leva';
import { useMemo, useRef } from 'react';
import { useWorld } from 'koota/react';
import { useNetworkStore } from '@/features/network/usePeerNetwork';
import { useRemotePlayerStore } from '@/features/player/stores/useRemotePlayerStore';
import { useRemoteSnowballStore } from '@/features/snowball/stores/useRemoteSnowballStore';
import getPlayerLocation from '@/core/systems/getPlayerLocation';
import { SnowballRef } from '@/core/traits/SnowballRef';
import { snowballSettings } from '@/features/snowball/constants';
import { getSnowImpactHillHeight, getSnowImpactHillRadiusFromScore, getSnowImpactHillScore, getSnowImpactHillThickness, sampleSnowSurfaceRadius, useSnowImpactHillStore } from '@/features/planet/snow';

export const useSnowImpactHillLeva = () => {
  const world = useWorld();
  const localPeerId = useNetworkStore((s) => s.peerId);
  const syncSnowImpactHill = useNetworkStore((s) => s.syncSnowImpactHill);
  const remotePlayers = useRemotePlayerStore((s) => s.remotePlayers);
  const remoteSnowballs = useRemoteSnowballStore((s) => s.snowballs);
  const selectedRef = useRef('local');
  const localPeerIdRef = useRef(localPeerId);
  const syncSnowImpactHillRef = useRef(syncSnowImpactHill);
  const remotePlayersRef = useRef(remotePlayers);
  const remoteSnowballsRef = useRef(remoteSnowballs);
  localPeerIdRef.current = localPeerId;
  syncSnowImpactHillRef.current = syncSnowImpactHill;
  remotePlayersRef.current = remotePlayers;
  remoteSnowballsRef.current = remoteSnowballs;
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
      let snowballRadius = id === 'local'
        ? snowballSettings.initialRadius
        : remoteSnowballsRef.current[id]?.radius ?? snowballSettings.initialRadius;
      if (id === 'local') {
        world.query(SnowballRef).updateEach(([snowball]) => {
          snowballRadius = snowball.radius;
        });
      }
      const score = getSnowImpactHillScore(snowballRadius);
      const hillRadius = getSnowImpactHillRadiusFromScore(score);
      const hillHeight = getSnowImpactHillHeight(score);
      const hillThickness = getSnowImpactHillThickness(score);
      const playerPosition = remote ? new THREE.Vector3(remote.position.x, remote.position.y, remote.position.z) : getPlayerLocation(world).clone();
      const surfaceDirection = playerPosition.clone().normalize();
      const surfacePosition = surfaceDirection.multiplyScalar(sampleSnowSurfaceRadius(surfaceDirection));
      const sourcePeerId = localPeerIdRef.current;
      const hillId = `${sourcePeerId || 'local'}:${Date.now()}:${Math.random().toString(36).slice(2)}`;
      useSnowImpactHillStore.getState().addHill(surfacePosition, hillRadius, hillHeight, hillThickness, score, hillId);
      syncSnowImpactHillRef.current?.({
        id: hillId,
        position: { x: surfacePosition.x, y: surfacePosition.y, z: surfacePosition.z },
        radius: hillRadius,
        height: hillHeight,
        thickness: hillThickness,
        score,
        sourcePeerId,
      });
    }),
    clear: button(() => useSnowImpactHillStore.getState().clear()),
  }, { render: (get) => get('scene') === 'SNOW' || get('scene') === 'PLANET', collapsed: true });
};
