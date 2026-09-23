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
  SPEED_BOOST: 20,    // additive bonus on top of maxMovementSpeed
  SNOWBALL_GROW: 0.8, // radius bonus added to current snowball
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
