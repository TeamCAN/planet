import type { ItemType } from './types';

export const ITEM_DURATION = {
  SPEED_BOOST: 30,
  HANDLING: 15,
} as const;

export const ITEM_SPAWN = {
  respawnDelay: 15, // seconds after pickup
  floatHeight: 1.2, // offset above surface
} as const;

export const ITEM_EFFECTS = {
  SPEED_BOOST: 1.5, // maxMovementSpeed에 곱하는 배수 (가산이 아니다)
  SNOWBALL_GROW: 50, // 눈덩이 점수 증가량. 점수가 크기/대미지의 단일 진실원이라 반지름 대신 점수를 올린다.
} as const;

/**
 * HANDLING 아이템의 조작 페널티 완화량. 기본 계수에 그대로 더해진다.
 *
 * 원래 이름은 FREE_TURN이었고 회전 스무딩을 건너뛰는 "즉각 반응" 아이템이었다.
 * 그 스무딩(turnAcceleration/currentTurnVelocity)이 리팩터로 사라지면서 의미를
 * 잃어, 지금은 조작이 둔해지는 원인 전반을 덜어주는 물건이다.
 *
 * 크기 축(*_RADIUS_PENALTY)만 완화하면 "아이템 든 큰 눈덩이"가 "맨몸 작은
 * 눈덩이"를 절대 못 넘는다. 그 천장이 곧 체감의 한계라, 큰 눈덩이를 편하게
 * 만들어 주는 게 이 아이템의 목적이라는 판단에 따라 속도 축까지 완화한다.
 * 크기 서열 역전은 의도된 것이다 — 아이템을 든 쪽이 더 잘 도는 게 정상이다.
 */
export const HANDLING_RELIEF = {
  // 크기 축: 눈덩이가 커서 생긴 둔함
  radiusPenalty: -0.3, // 회전 페널티 0.45 → 0.15
  accelPenalty: -0.25, // 가속 페널티 0.4 → 0.15
  brakePenalty: -0.2, // 제동 페널티 0.35 → 0.15
  // 속도 축: 빠르게 달릴 때 회전이 깎이는 몫. 여기가 실제 체감을 좌우한다.
  speedPenalty: -0.25, // 속도 회전 페널티 0.7 → 0.45
  speedPenaltyFloor: 0.15, // 속도 페널티 하한 0.2 → 0.35
} as const;

export const ITEM_COLORS: Record<ItemType, string> = {
  SPEED_BOOST: '#ffdd00',
  SNOWBALL_GROW: '#44aaff',
  HANDLING: '#cc44ff',
  DUMMY_DROP: '#7ddf8e',
  DUMMY_DROP_ELITE: '#d6ff6f',
  HEALTH_PACK: '#ff5a6e',
  // 수류탄 팩 몸통. 경험치(연두)와 구분되게 어두운 올리브색에 노란 뇌관·고리를 붙여 그린다(DropItemInstances).
  GRENADE_PACK: '#3f5a22',
} as const;

export const ITEM_SIZE = 1.6;
export const ITEM_GLOW_SCALE = 5.5;

// 부유/회전 애니메이션
export const ITEM_FLOAT_SPEED = 1.8;
export const ITEM_FLOAT_AMPLITUDE = 0.25;
export const ITEM_SPIN_SPEED = 1.4;

// 플레이어 몸 기준 픽업 거리. 눈덩이는 여기에 현재 반지름이 더해진다.
export const ITEM_PICKUP_RADIUS = 3.5;

// 픽업 판정 주기 (아이템은 제자리에 고정이라 매 프레임 검사할 필요가 없다)
export const ITEM_PICKUP_CHECK_INTERVAL = 0.1;

export const ITEM_TYPES: ItemType[] = ['SPEED_BOOST', 'SNOWBALL_GROW', 'HANDLING'];

// 타입별 추첨 가중치 (합이 1일 필요는 없다)
export const ITEM_TYPE_WEIGHTS: Record<ItemType, number> = {
  SPEED_BOOST: 4,
  SNOWBALL_GROW: 3,
  HANDLING: 3,
  DUMMY_DROP: 0,
  DUMMY_DROP_ELITE: 0,
  HEALTH_PACK: 0,
  GRENADE_PACK: 0,
} as const;

export const ITEM_SCALES: Record<ItemType, number> = {
  SPEED_BOOST: 1,
  SNOWBALL_GROW: 1,
  HANDLING: 1,
  DUMMY_DROP: 1,
  DUMMY_DROP_ELITE: 1.5,
  HEALTH_PACK: 1.2,
  GRENADE_PACK: 1.2,
} as const;
