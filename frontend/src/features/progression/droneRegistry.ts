import * as THREE from "three";

// 다른 플레이어의 증강은 알 수 없으므로, 자동 공격이 관측된 뒤 이 시간 동안 드론을 띄운다.
export const REMOTE_DRONE_LINGER_MS = 8000;

// 이번 프레임에 그려진 드론 위치. 전격탄 이펙트가 발사 지점으로 쓴다.
export const dronePositions = new Map<string, THREE.Vector3>();
export const droneLastCastAt = new Map<string, number>();

export function noteDroneCast(playerId: string, now: number) {
  droneLastCastAt.set(playerId, now);
}

export function clearDrones() {
  dronePositions.clear();
  droneLastCastAt.clear();
}
