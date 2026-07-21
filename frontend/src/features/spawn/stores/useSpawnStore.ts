import { create } from 'zustand';

interface SpawnState {
  respawnRequestId: number;
  requestRespawn: () => void;
}

export const useSpawnStore = create<SpawnState>((set) => ({
  respawnRequestId: 0,
  requestRespawn: () => set((state) => ({ respawnRequestId: state.respawnRequestId + 1 })),
}));
