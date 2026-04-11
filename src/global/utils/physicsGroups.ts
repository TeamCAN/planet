import { interactionGroups } from "@react-three/rapier";

/**
 * Physics collision group indices (0–15)
 * 카메라 레이캐스트에서 특정 콜라이더를 제외하기 위한 그룹 정의
 */
export const PhysicsGroups = {
  WORLD: 0,    // 지형, 장애물 등 기본 월드 오브젝트
  SNOWBALL: 1, // 눈덩이 (카메라 레이캐스트에서 제외)
  WATER: 2,    // 물
  SENSOR: 100, // 센서용 그룹
} as const;

/**
 * 눈덩이 BallCollider에 적용할 collision groups
 * - 그룹 1(SNOWBALL)에 속함
 * - 물리 시뮬레이션은 모든 그룹과 상호작용 (기존 동작 유지)
 */
export const SNOWBALL_COLLISION_GROUPS = interactionGroups(
  PhysicsGroups.SNOWBALL, // membership: 그룹 1
  // filter 생략 → 기본값 0xFFFF (모든 그룹과 물리 충돌 유지)
);

export const WATER_COLLISION_GROUPS = interactionGroups(
  PhysicsGroups.WATER, // membership: 그룹 2
  // filter 생략 → 기본값 0xFFFF (모든 그룹과 물리 충돌 유지)
);

export const SENSOR_COLLISION_GROUPS = interactionGroups(
  PhysicsGroups.SENSOR, // membership: 그룹 100
  // filter 생략 → 기본값 0xFFFF (모든 그룹과 물리 충돌 유지)
);

/**
 * 카메라 레이캐스트용 filterGroups
 * - 그룹 0(WORLD)에 속한 콜라이더만 감지
 * - 그룹 1(SNOWBALL)은 감지하지 않음
 */
export const CAMERA_RAY_FILTER_GROUPS = interactionGroups(
  15,                    // ray membership: 그룹 15 (임의)
  [PhysicsGroups.WORLD], // filter: WORLD 그룹만 감지
);
