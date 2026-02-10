import { create } from 'zustand';

export interface Obstacle {
  id: string;
  position: [number, number, number];
  size: [number, number, number];
  type?: string;
}

export interface ObstacleState {
  obstacles: Obstacle[];
  addObstacle: (obstacle: Obstacle) => void;
  updateObstacle: (id: string, position: [number, number, number]) => void;
  removeObstacle: (index: number) => void;
  clearObstacles: () => void;
}

export const useObstacleStore = create<ObstacleState>((set) => ({
  obstacles: [],

  addObstacle: (obstacle) =>
    set((state) => ({
      obstacles: [...state.obstacles, obstacle],
    })),

  updateObstacle: (id, position) =>
    set((state) => ({
      obstacles: state.obstacles.map((obs) =>
        obs.id === id ? { ...obs, position } : obs
      ),
    })),

  removeObstacle: (index) =>
    set((state) => ({
      obstacles: state.obstacles.filter((_, i) => i !== index),
    })),

  clearObstacles: () => set({ obstacles: [] }),
}));
