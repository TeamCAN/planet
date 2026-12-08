import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useWorld } from "koota/react";
import * as THREE from "three";
import { EnemyRef } from "@/core/traits/EnemyRef";
import { ENEMY_ELITE_SCALE, ENEMY_NORMAL_SCALE } from "@/features/enemy/constants";
import { useProgressionStore } from "@/features/progression/useProgressionStore";
import { useIsScopedIn } from "@/features/weapon/heldWeaponAim";
import { ENEMY_WEAK_POINT } from "@/features/weapon/weaponDefs";

const CAPACITY = 128;

/**
 * 조준경으로 조준하는 동안 적의 약점을 몸 위에 겹쳐 보여준다. 약점은 서버가 같은 위치와 크기로 판정한다.
 * 항상 마운트해 두고 인스턴스 수만 바꿔, 조준할 때 재질이 새로 컴파일되지 않게 한다.
 */
export function EnemyWeakPointMarkers() {
  const world = useWorld();
  const scoped = useIsScopedIn();
  const markers = useRef<THREE.InstancedMesh>(null);
  const scratch = useRef({ dummy: new THREE.Object3D(), up: new THREE.Vector3() });

  useFrame(({ clock }) => {
    const mesh = markers.current;
    if (!mesh) return;
    if (!scoped) { mesh.count = 0; return; }
    let count = 0;
    if (scoped) {
      const { dummy, up } = scratch.current;
      const pulse = 1 + Math.sin(clock.elapsedTime * 6) * 0.08;
      // 전용 강화로 넓어진 약점은 서버 판정과 같은 크기로 그린다.
      const weakPointScale = useProgressionStore.getState().snapshot.stats.weakPointScale;
      world.query(EnemyRef).updateEach(([enemy]) => {
        if (count === CAPACITY || enemy.hp <= 0 || !enemy.rigidBody) return;
        const position = enemy.rigidBody.translation();
        const scale = enemy.isElite ? ENEMY_ELITE_SCALE : ENEMY_NORMAL_SCALE;
        up.set(position.x, position.y, position.z).normalize();
        dummy.position.set(position.x, position.y, position.z).addScaledVector(up, ENEMY_WEAK_POINT.height * scale);
        dummy.scale.setScalar(ENEMY_WEAK_POINT.radius * scale * weakPointScale * pulse);
        dummy.updateMatrix();
        mesh.setMatrixAt(count++, dummy.matrix);
      });
    }
    mesh.count = count;
    if (count > 0) {
      mesh.instanceMatrix.clearUpdateRanges();
      mesh.instanceMatrix.addUpdateRange(0, count * 16);
      mesh.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <instancedMesh ref={markers} args={[undefined, undefined, CAPACITY]} count={0} frustumCulled={false} renderOrder={10}>
      <sphereGeometry args={[1, 16, 12]} />
      <meshBasicMaterial color="#ff3b4e" transparent opacity={0.6} depthTest={false} depthWrite={false} toneMapped={false} />
    </instancedMesh>
  );
}
