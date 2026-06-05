export const ObstacleLayer = {
  Default: 0,
  Terrain: 1,
  Structure: 2,
  Projectile: 3,
  Snowball: 4,
  Item: 5,
  Npc: 6,
  Player: 7,
} as const;

export type ObstacleLayer = (typeof ObstacleLayer)[keyof typeof ObstacleLayer];

export interface Obstacle {
  id: string;
  position: [number, number, number];
  size: [number, number, number];
  type?: string;
  layer: ObstacleLayer;
}
