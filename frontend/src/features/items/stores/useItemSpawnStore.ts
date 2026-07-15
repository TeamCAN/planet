import { create } from 'zustand';
import type { SpawnedItem } from '../types';

// Zustand store shape for tracking all world item instances (position, active state, respawn timing).
interface ItemSpawnState {
  items: SpawnedItem[];
  setItems: (items: SpawnedItem[]) => void;
  pickUpItem: (id: string) => void;
  respawnItem: (id: string, position: [number, number, number], up: [number, number, number]) => void;
  reset: () => void;
}

export const useItemSpawnStore = create<ItemSpawnState>((set) => ({
  items: [],

  // Replace the entire item list (used for initial spawn).
  setItems: (items) => set({ items }),

  // Mark an item inactive after pickup and stamp the time so it can respawn later.
  pickUpItem: (id) => set(s => ({
    items: s.items.map(item =>
      item.id === id
        ? { ...item, active: false, respawnAt: Date.now() / 1000 }
        : item
    ),
  })),

  // Reactivate an item at a new position/orientation and clear its respawn timestamp.
  respawnItem: (id, position, up) => set(s => ({
    items: s.items.map(item =>
      item.id === id
        ? { ...item, active: true, position, up, respawnAt: null }
        : item
    ),
  })),

  // Clear all items (e.g. on game reset).
  reset: () => set({ items: [] }),
}));