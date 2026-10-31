import { useLayoutEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useNetworkStore } from '@/features/network/stores/useNetworkStore';
import { remoteInterpolatedPositions } from '@/features/player/remotePlayerRegistry';
import { usePlayerStatsStore } from '@/features/player/stores/usePlayerStatsStore';
import { shields } from './skillReactions';

const CAPACITY = 16;
const RADIUS = 1.6;
// 몸 중심에 맞추려고 발 위치에서 이만큼 올린다.
const LIFT = 0.9;
const HIT_FLASH_MS = 180;
const FULL = new THREE.Color('#5fe8ff');
const LOW = new THREE.Color('#ff6a5c');
const HIT = new THREE.Color('#ffffff');

/**
 * 보호막을 켠 플레이어를 감싸고 따라다니는 구체. 남은 흡수량이 줄수록 작아지지 않고 색이 붉어지며,
 * 맞을 때마다 하얗게 번쩍인다. 다른 플레이어의 보호막도 같은 이벤트로 그린다.
 */
export function ShieldBubbles({ active = true }: { active?: boolean }) {
  const shells = useRef<THREE.InstancedMesh>(null);
  const grids = useRef<THREE.InstancedMesh>(null);
  const scratch = useRef({ dummy: new THREE.Object3D(), color: new THREE.Color(), up: new THREE.Vector3() });
  useLayoutEffect(() => {
    shells.current?.setColorAt(0, scratch.current.color);
    grids.current?.setColorAt(0, scratch.current.color);
  }, []);

  useFrame(({ clock }) => {
    if (!shells.current || !grids.current) return;
    if (!active) { shells.current.count = 0; grids.current.count = 0; return; }
    const now = performance.now();
    const { dummy, color, up } = scratch.current;
    const localId = useNetworkStore.getState().playerId || 'local';
    let count = 0;
    for (const [playerId, shield] of shields) {
      if (now >= shield.until || shield.hp <= 0) { shields.delete(playerId); continue; }
      if (count === CAPACITY) break;
      let position: THREE.Vector3 | undefined;
      if (playerId === localId) {
        const [x, y, z] = usePlayerStatsStore.getState().position;
        position = dummy.position.set(x, y, z);
      } else {
        const remote = remoteInterpolatedPositions.get(playerId);
        if (!remote) continue;
        position = dummy.position.copy(remote);
      }
      up.copy(position).normalize();
      position.addScaledVector(up, LIFT);
      const share = shield.max > 0 ? shield.hp / shield.max : 0;
      const hit = Math.max(0, 1 - (now - shield.hitAt) / HIT_FLASH_MS);
      // 끝나기 직전 1초는 깜빡여 곧 꺼진다는 걸 알린다.
      const ending = shield.until - now < 1000 && Math.sin(now * 0.03) < 0;
      dummy.quaternion.identity();
      dummy.rotateY(clock.elapsedTime * 0.6);
      dummy.scale.setScalar(RADIUS * (1 + hit * 0.08));
      dummy.updateMatrix();
      shells.current.setMatrixAt(count, dummy.matrix);
      grids.current.setMatrixAt(count, dummy.matrix);
      color.copy(LOW).lerp(FULL, share).lerp(HIT, hit).multiplyScalar(ending ? 0.35 : 1);
      shells.current.setColorAt(count, color);
      grids.current.setColorAt(count, color);
      count++;
    }
    for (const mesh of [shells.current, grids.current]) {
      mesh.count = count;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  });

  return <>
    <instancedMesh ref={shells} args={[undefined, undefined, CAPACITY]} count={0} frustumCulled={false}>
      <sphereGeometry args={[1, 24, 16]} />
      <meshBasicMaterial transparent opacity={0.18} depthWrite={false} toneMapped={false} side={THREE.DoubleSide} />
    </instancedMesh>
    <instancedMesh ref={grids} args={[undefined, undefined, CAPACITY]} count={0} frustumCulled={false}>
      <icosahedronGeometry args={[1.02, 1]} />
      <meshBasicMaterial wireframe transparent opacity={0.55} depthWrite={false} toneMapped={false} />
    </instancedMesh>
  </>;
}
