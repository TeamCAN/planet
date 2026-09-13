import type { ItemType } from './types';

export const ITEM_DURATION = {
  SPEED_BOOST: 30,
  FREE_TURN: 30,
} as const;

export const ITEM_SPAWN = {
  count: 6,
  minRadius: 25,
  maxRadius: 80,
  respawnDelay: 15,  // seconds after pickup
  floatHeight: 1.2,  // offset above surface
} as const;

export const ITEM_EFFECTS = {
  SPEED_BOOST: 20,   // additive bonus on top of maxMovementSpeed
  SNOWBALL_GROW: 0.8, // radius bonus added to current snowball
} as const;

export const ITEM_COLORS: Record<ItemType, string> = {
  SPEED_BOOST: '#ffdd00',
  SNOWBALL_GROW: '#44aaff',
  FREE_TURN: '#cc44ff',
  DUMMY_DROP: '#7ddf8e',
  DUMMY_DROP_ELITE: '#d6ff6f',
} as const;

export const ITEM_PICKUP_RADIUS = 3.5;  // 플레이어 또는 눈덩이와의 거리 기준

export const ITEM_TYPES: ItemType[] = ['SPEED_BOOST', 'SNOWBALL_GROW', 'FREE_TURN'];

export const ITEM_SCALES: Record<ItemType, number> = {
  SPEED_BOOST: 1,
  SNOWBALL_GROW: 1,
  FREE_TURN: 1,
  DUMMY_DROP: 1,
  DUMMY_DROP_ELITE: 1.5,
} as const;
