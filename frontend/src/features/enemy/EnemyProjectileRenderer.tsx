import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { ENEMY_PROJECTILE_COLOR } from "@/features/enemy/constants";
import {
  clearEnemyProjectiles,
  drainEnemyProjectileImpacts,
  getEnemyProjectiles,
} from "@/features/enemy/enemyProjectileFeed";

const MAX_SHOTS = 128;
const MAX_IMPACTS = 32;
const SHOT_RADIUS = 0.32;
const IMPACT_MS = 260;
// Extrapolate at most a little past the last server tick (50ms), so a dropped packet does not fling shots.
const MAX_EXTRAPOLATION_SECONDS = 0.12;

const _object = new THREE.Object3D();
const _target = new THREE.Vector3();

// 서버가 계산한 원거리 몹 유도탄. 서버 틱 사이를 진행 방향으로 외삽하고, 표시 위치는 부드럽게 따라간다.
export function EnemyProjectileRenderer() {
  const shotsRef = useRef<THREE.InstancedMesh>(null);
  const impactsRef = useRef<THREE.InstancedMesh>(null);
  const displayed = useRef(new Map<string, THREE.Vector3>());
  const impacts = useRef<{ position: THREE.Vector3; at: number }[]>([]);
  const seenRef = useRef(new Set<string>());
  const geometry = useMemo(() => new THREE.IcosahedronGeometry(SHOT_RADIUS, 1), []);

  useEffect(() => () => {
    geometry.dispose();
    clearEnemyProjectiles();
  }, [geometry]);

  useFrame((_, delta) => {
    const now = performance.now();
    const { shots, receivedAt } = getEnemyProjectiles();
    const age = Math.min(Math.max(0, (now - receivedAt) / 1000), MAX_EXTRAPOLATION_SECONDS);
    const alpha = 1 - Math.exp(-30 * Math.min(delta, 0.05));
    const seen = seenRef.current;
    seen.clear();

    const shotMesh = shotsRef.current;
    if (shotMesh) {
      let count = 0;
      for (const shot of shots) {
        if (count >= MAX_SHOTS) break;
        seen.add(shot.id);
        _target.set(
          shot.position.x + shot.direction.x * shot.speed * age,
          shot.position.y + shot.direction.y * shot.speed * age,
          shot.position.z + shot.direction.z * shot.speed * age,
        );
        let position = displayed.current.get(shot.id);
        if (!position) {
          position = _target.clone();
          displayed.current.set(shot.id, position);
        } else {
          position.lerp(_target, alpha);
        }
        _object.position.copy(position);
        _object.scale.setScalar(1);
        _object.updateMatrix();
        shotMesh.setMatrixAt(count++, _object.matrix);
      }
      shotMesh.count = count;
      if (count > 0) {
        shotMesh.instanceMatrix.clearUpdateRanges();
        shotMesh.instanceMatrix.addUpdateRange(0, count * 16);
        shotMesh.instanceMatrix.needsUpdate = true;
      }
    }
    for (const id of displayed.current.keys()) {
      if (!seen.has(id)) displayed.current.delete(id);
    }

    for (const impact of drainEnemyProjectileImpacts()) {
      impacts.current.push({ position: new THREE.Vector3(impact.position.x, impact.position.y, impact.position.z), at: now });
      if (impacts.current.length > MAX_IMPACTS) impacts.current.shift();
    }
    let alive = 0;
    for (const impact of impacts.current) if (now - impact.at < IMPACT_MS) impacts.current[alive++] = impact;
    impacts.current.length = alive;
    const impactMesh = impactsRef.current;
    if (impactMesh) {
      impacts.current.forEach((impact, index) => {
        const t = (now - impact.at) / IMPACT_MS;
        _object.position.copy(impact.position);
        // A quick burst that swells and collapses, readable without transparent sorting.
        _object.scale.setScalar(Math.sin(Math.PI * t) * 2.4 + 0.01);
        _object.updateMatrix();
        impactMesh.setMatrixAt(index, _object.matrix);
      });
      impactMesh.count = impacts.current.length;
      if (alive > 0) {
        impactMesh.instanceMatrix.clearUpdateRanges();
        impactMesh.instanceMatrix.addUpdateRange(0, alive * 16);
        impactMesh.instanceMatrix.needsUpdate = true;
      }
    }
  });

  return (
    <>
      <instancedMesh ref={shotsRef} args={[geometry, undefined, MAX_SHOTS]} count={0} frustumCulled={false}>
        <meshBasicMaterial color={ENEMY_PROJECTILE_COLOR} toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={impactsRef} args={[geometry, undefined, MAX_IMPACTS]} count={0} frustumCulled={false}>
        <meshBasicMaterial color={ENEMY_PROJECTILE_COLOR} toneMapped={false} />
      </instancedMesh>
    </>
  );
}
