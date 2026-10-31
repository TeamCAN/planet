import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useNetworkStore } from '@/features/network/stores/useNetworkStore';
import { usePlayerDeathStore } from '@/features/player/death/stores/usePlayerDeathStore';
import { remoteInterpolatedPositions } from '@/features/player/remotePlayerRegistry';
import { usePlayerStatsStore } from '@/features/player/stores/usePlayerStatsStore';
import { clearDrones, droneLastCastAt, dronePositions, REMOTE_DRONE_LINGER_MS } from './droneRegistry';
import { useProgressionStore } from './useProgressionStore';

const CAPACITY = 16;
const HOVER_HEIGHT = 2.3;
const ORBIT_RADIUS = 0.9;
const ORBIT_SPEED = 1.2;
const BODY_SIZE = 0.22;
const _reference = new THREE.Vector3();

/**
 * 자동 공격 증강(전격탄, 충격 파동)을 가진 플레이어 곁을 도는 드론.
 * 내 드론은 보유 증강으로, 남의 드론은 최근에 관측된 자동 공격으로 띄운다.
 * 고정 인스턴스 풀이라 드론이 생기거나 사라져도 씬 노드가 바뀌지 않는다.
 */
export function AutoAttackDrones({ active = true }: { active?: boolean }) {
  const bodies = useRef<THREE.InstancedMesh>(null);
  const eyes = useRef<THREE.InstancedMesh>(null);
  const scratch = useRef({
    dummy: new THREE.Object3D(), base: new THREE.Vector3(), up: new THREE.Vector3(),
    side: new THREE.Vector3(), forward: new THREE.Vector3(),
    seen: new Set<string>(), phases: new Map<string, number>(),
  });
  useEffect(() => () => { clearDrones(); }, []);

  useFrame(({ clock }) => {
    if (!bodies.current || !eyes.current) return;
    if (!active) { bodies.current.count = 0; eyes.current.count = 0; return; }
    const now = performance.now();
    const time = clock.elapsedTime;
    const { dummy, base, up, side, forward } = scratch.current;
    let count = 0;
    const { seen, phases } = scratch.current;
    seen.clear();

    const place = (playerId: string, x: number, y: number, z: number) => {
      if (count === CAPACITY) return;
      base.set(x, y, z);
      up.copy(base).normalize();
      if (up.lengthSq() < 0.000001) return;
      // 플레이어마다 다른 위상으로 돌아 여러 드론이 겹치지 않는다.
      let phase = phases.get(playerId);
      if (phase == null) {
        phase = 0;
        for (let i = 0; i < playerId.length; i++) phase = (phase * 31 + playerId.charCodeAt(i)) >>> 0;
        phases.set(playerId, phase);
      }
      const angle = time * ORBIT_SPEED + (phase % 628) / 100;
      side.crossVectors(up, Math.abs(up.y) < 0.9 ? _reference.set(0, 1, 0) : _reference.set(1, 0, 0)).normalize();
      forward.crossVectors(up, side);
      const position = dronePositions.get(playerId) ?? new THREE.Vector3();
      position.copy(base)
        .addScaledVector(up, HOVER_HEIGHT + Math.sin(time * 3 + phase) * 0.12)
        .addScaledVector(side, Math.cos(angle) * ORBIT_RADIUS)
        .addScaledVector(forward, Math.sin(angle) * ORBIT_RADIUS);
      dronePositions.set(playerId, position);
      seen.add(playerId);

      dummy.position.copy(position);
      dummy.quaternion.setFromUnitVectors(_reference.set(0, 1, 0), up);
      dummy.rotateY(time * 2);
      dummy.scale.set(BODY_SIZE, BODY_SIZE * 0.55, BODY_SIZE);
      dummy.updateMatrix();
      bodies.current!.setMatrixAt(count, dummy.matrix);
      dummy.scale.setScalar(BODY_SIZE * 0.45);
      dummy.updateMatrix();
      eyes.current!.setMatrixAt(count, dummy.matrix);
      count++;
    };

    const localId = useNetworkStore.getState().playerId || 'local';
    const ranks = useProgressionStore.getState().snapshot.upgradeRanks;
    if (((ranks.ARC_BOLT ?? 0) > 0 || (ranks.PULSE ?? 0) > 0) && usePlayerDeathStore.getState().status === 'alive') {
      const [x, y, z] = usePlayerStatsStore.getState().position;
      place(localId, x, y, z);
    }
    for (const [playerId, castAt] of droneLastCastAt) {
      if (now - castAt > REMOTE_DRONE_LINGER_MS) { droneLastCastAt.delete(playerId); continue; }
      const remote = playerId === localId ? undefined : remoteInterpolatedPositions.get(playerId);
      if (remote) place(playerId, remote.x, remote.y, remote.z);
    }
    for (const playerId of dronePositions.keys()) if (!seen.has(playerId)) dronePositions.delete(playerId);
    for (const playerId of phases.keys()) if (!seen.has(playerId)) phases.delete(playerId);

    bodies.current.count = count; eyes.current.count = count;
    if (count > 0) for (const mesh of [bodies.current, eyes.current]) {
      mesh.instanceMatrix.clearUpdateRanges();
      mesh.instanceMatrix.addUpdateRange(0, count * 16);
      mesh.instanceMatrix.needsUpdate = true;
    }
  });

  return <>
    <instancedMesh ref={bodies} args={[undefined, undefined, CAPACITY]} count={0} frustumCulled={false}>
      <octahedronGeometry args={[1, 0]} /><meshBasicMaterial color="#3a4654" toneMapped={false} />
    </instancedMesh>
    <instancedMesh ref={eyes} args={[undefined, undefined, CAPACITY]} count={0} frustumCulled={false}>
      <sphereGeometry args={[1, 10, 8]} /><meshBasicMaterial color="#90ebff" toneMapped={false} />
    </instancedMesh>
  </>;
}
