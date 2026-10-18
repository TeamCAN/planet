// The kinds of pickup items that can appear in the world.
export type ItemType = 'SPEED_BOOST' | 'SNOWBALL_GROW' | 'FREE_TURN' | 'DUMMY_DROP' | 'DUMMY_DROP_ELITE';

// A single item instance placed in the world, including its pickup/respawn state.
export interface SpawnedItem {
  id: string;
  type: ItemType;
  position: [number, number, number];
  up: [number, number, number];
  active: boolean;
  respawnAt: number | null; // Date.now() / 1000 at pickup time
  respawnable?: boolean;
}
