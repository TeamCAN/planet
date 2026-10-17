// 스트리밍으로 생성된 장애물 콜라이더 handle → 배치 id.
// 눈덩이 충돌 판정이 부딪힌 콜라이더가 어떤 나무/돌인지 역으로 찾을 때 쓴다.
const obstacleIdByColliderHandle = new Map<number, string>();

export function registerObstacleCollider(handle: number, id: string): void {
  obstacleIdByColliderHandle.set(handle, id);
}

export function unregisterObstacleCollider(handle: number): void {
  obstacleIdByColliderHandle.delete(handle);
}

export function getObstacleIdByColliderHandle(handle: number): string | undefined {
  return obstacleIdByColliderHandle.get(handle);
}
