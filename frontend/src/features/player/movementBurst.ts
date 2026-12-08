import * as THREE from "three";

const _direction = new THREE.Vector3();
let remaining = 0;
let speed = 0;

// 점멸과 질풍참처럼 짧은 시간에 정해진 거리를 밀어내는 이동. 캐릭터 컨트롤러를 거치므로 벽은 통과하지 못한다.
export function startMovementBurst(direction: THREE.Vector3, distance: number, durationMs: number) {
  if (direction.lengthSq() < 0.000001 || distance <= 0) return;
  _direction.copy(direction).normalize();
  remaining = distance;
  speed = distance / (Math.max(1, durationMs) / 1000);
}

export function clearMovementBurst() {
  remaining = 0;
}

// 이번 프레임 몫을 movement에 더한다. 행성 곡면을 따라가도록 매 프레임 지면에 다시 투영한다.
export function applyMovementBurst(movement: THREE.Vector3, up: THREE.Vector3, delta: number) {
  if (remaining <= 0) return;
  _direction.projectOnPlane(up);
  if (_direction.lengthSq() < 0.000001) {
    remaining = 0;
    return;
  }
  _direction.normalize();
  const step = Math.min(remaining, speed * delta);
  remaining -= step;
  movement.addScaledVector(_direction, step);
}
