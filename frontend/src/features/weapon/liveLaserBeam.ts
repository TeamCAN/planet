import * as THREE from "three";

const LIVE_BEAM_HOLD_MS = 80;

// 누르고 있는 동안 총구에서 조준점까지 이어지는 내 레이저 광선. 발사 시스템이 매 프레임 갱신하고 이펙트가 그린다.
export const liveLaserBeam = {
  until: 0,
  origin: new THREE.Vector3(),
  target: new THREE.Vector3(),
  // 과열 갈래로 굵어지는 배율(1이면 기본 굵기)
  width: 1,
};

export function showLiveLaserBeam(origin: THREE.Vector3, target: THREE.Vector3, now: number, width = 1) {
  liveLaserBeam.origin.copy(origin);
  liveLaserBeam.target.copy(target);
  liveLaserBeam.until = now + LIVE_BEAM_HOLD_MS;
  liveLaserBeam.width = width;
}
