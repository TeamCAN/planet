import type { ItemType } from './types';

export const ITEM_DURATION = {
  SPEED_BOOST: 30,
  FREE_TURN: 30,
} as const;

export const ITEM_SPAWN = {
  respawnDelay: 15, // seconds after pickup
  floatHeight: 1.2, // offset above surface
} as const;

export const ITEM_EFFECTS = {
  SPEED_BOOST: 1.2, // maxMovementSpeed에 곱하는 배수 (가산이 아니다)
  SNOWBALL_GROW: 50, // 눈덩이 점수 증가량. 점수가 크기/대미지의 단일 진실원이라 반지름 대신 점수를 올린다.
} as const;

/**
 * FREE_TURN 아이템의 조작 페널티 완화량.
 *
 * 무효화가 아니라 기본 계수에 델타를 더해 한 단계 가볍게만 만든다.
 * (예전에는 turnMultiplier를 1.0으로 덮어써서 바이옴 마찰까지 통째로 날렸다.)
 *
 * 여기 들어가는 값은 반드시 **크기 기반 페널티**(updateSnowPlayerMovement의
 * *_RADIUS_PENALTY)뿐이다. 속도 페널티처럼 크기와 무관한 계수를 함께 완화하면
 * "큰 눈덩이 + 아이템"이 "작은 눈덩이 맨몸"보다 민첩해져 크기 서열이 뒤집힌다.
 * 같은 축에서만 빼고 더하면 그 역전이 구조적으로 불가능하다.
 */
export const FREE_TURN_HANDLING_RELIEF = {
  radiusPenalty: -0.2, // 회전 페널티 0.5 → 0.3
  accelPenalty: -0.2, // 가속 페널티 0.45 → 0.25
  brakePenalty: -0.2, // 제동 페널티 0.4 → 0.2
} as const;

export const ITEM_COLORS: Record<ItemType, string> = {
  SPEED_BOOST: '#ffdd00',
  SNOWBALL_GROW: '#44aaff',
  FREE_TURN: '#cc44ff',
  DUMMY_DROP: '#7ddf8e',
  DUMMY_DROP_ELITE: '#d6ff6f',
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

export const ITEM_TYPES: ItemType[] = ['SPEED_BOOST', 'SNOWBALL_GROW', 'FREE_TURN'];

// 타입별 추첨 가중치 (합이 1일 필요는 없다)
export const ITEM_TYPE_WEIGHTS: Record<ItemType, number> = {
  SPEED_BOOST: 4,
  SNOWBALL_GROW: 3,
  FREE_TURN: 3,
  DUMMY_DROP: 0,
  DUMMY_DROP_ELITE: 0,
} as const;

export const ITEM_SCALES: Record<ItemType, number> = {
  SPEED_BOOST: 1,
  SNOWBALL_GROW: 1,
  FREE_TURN: 1,
  DUMMY_DROP: 1,
  DUMMY_DROP_ELITE: 1.5,
} as const;
