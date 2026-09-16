// Enumerates the categories of obstacles used for minimap/visibility filtering.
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

// Describes a single obstacle instance placed in the world, used by the obstacle store and minimap.
export interface Obstacle {
  id: string;
  position: [number, number, number];
  size: [number, number, number];
  type?: string;
  layer: ObstacleLayer;
}
