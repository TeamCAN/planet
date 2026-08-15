import { create } from 'zustand';

interface SpawnState {
  respawnRequestId: number;
  physicsAnchor: [number, number, number];
  requestRespawn: () => void;
  setPhysicsAnchor: (anchor: [number, number, number]) => void;
}

export const useSpawnStore = create<SpawnState>((set) => ({
  respawnRequestId: 0,
  physicsAnchor: [0, 1, 0],
  requestRespawn: () => set((state) => ({ respawnRequestId: state.respawnRequestId + 1 })),
  setPhysicsAnchor: (physicsAnchor) => set({ physicsAnchor }),
}));
