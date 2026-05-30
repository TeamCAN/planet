export type ItemType = 'SPEED_BOOST' | 'SNOWBALL_GROW' | 'FREE_TURN';

export interface SpawnedItem {
  id: string;
  type: ItemType;
  position: [number, number, number];
  up: [number, number, number];
  active: boolean;
  respawnAt: number | null; // Date.now() / 1000 at pickup time
}