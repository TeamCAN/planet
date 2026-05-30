import { create } from 'zustand';
import type { SpawnedItem } from '../types';

interface ItemSpawnState {
  items: SpawnedItem[];
  setItems: (items: SpawnedItem[]) => void;
  pickUpItem: (id: string) => void;
  respawnItem: (id: string, position: [number, number, number], up: [number, number, number]) => void;
  reset: () => void;
}

export const useItemSpawnStore = create<ItemSpawnState>((set) => ({
  items: [],

  setItems: (items) => set({ items }),

  pickUpItem: (id) => set(s => ({
    items: s.items.map(item =>
      item.id === id
        ? { ...item, active: false, respawnAt: Date.now() / 1000 }
        : item
    ),
  })),

  respawnItem: (id, position, up) => set(s => ({
    items: s.items.map(item =>
      item.id === id
        ? { ...item, active: true, position, up, respawnAt: null }
        : item
    ),
  })),

  reset: () => set({ items: [] }),
}));