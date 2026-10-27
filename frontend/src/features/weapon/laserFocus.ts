import type { World } from "koota";
import * as THREE from "three";
import { EnemyRef } from "@/core/traits/EnemyRef";

const _offset = new THREE.Vector3();

/**
 * 집중 갈래의 레이저가 따라붙을 적. 서버(DedicatedRoomRuntime.focusBeam)와 같이 조준선과 가장 가까운 각도의 적을 고른다.
 * 피해는 서버가 따로 판정하므로 여기 결과는 광선을 어디로 그릴지에만 쓴다.
 */
export function findLaserFocusTarget(
  world: World, origin: THREE.Vector3, direction: THREE.Vector3, coneDeg: number, range: number, out: THREE.Vector3,
) {
  if (coneDeg <= 0) return false;
  let best = Math.cos(THREE.MathUtils.degToRad(coneDeg));
  let found = false;
  world.query(EnemyRef).updateEach(([enemy]) => {
    if (enemy.hp <= 0 || !enemy.rigidBody) return;
    const position = enemy.rigidBody.translation();
    _offset.set(position.x, position.y, position.z).sub(origin);
    const distance = _offset.length();
    if (distance < 0.001 || distance > range) return;
    const alignment = _offset.dot(direction) / distance;
    if (alignment <= best) return;
    best = alignment;
    out.set(position.x, position.y, position.z);
    found = true;
  });
  return found;
}
