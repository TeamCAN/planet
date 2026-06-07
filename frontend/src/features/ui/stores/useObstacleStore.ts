import { create } from 'zustand';
import { ObstacleLayer, type Obstacle } from '@/features/ui/stores/types';

export interface ObstacleState {
  obstacles: Obstacle[];
  visibleLayers: Set<ObstacleLayer>;
  addObstacle: (obstacle: Obstacle) => void;
  updateObstacle: (id: string, position: [number, number, number]) => void;
  removeObstacle: (id: string) => void;
  clearObstacles: () => void;
  setVisibleLayers: (layers: ObstacleLayer[]) => void;
  addVisibleLayer: (layer: ObstacleLayer) => void;
  removeVisibleLayer: (layer: ObstacleLayer) => void;
}

export const useObstacleStore = create<ObstacleState>((set) => ({
  obstacles: [],
  visibleLayers: new Set<ObstacleLayer>([
    ObstacleLayer.Default,
    ObstacleLayer.Terrain,
    ObstacleLayer.Structure,
    ObstacleLayer.Projectile,
    ObstacleLayer.Snowball,
    ObstacleLayer.Item,
    ObstacleLayer.Npc,
    ObstacleLayer.Player,
  ]),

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

  removeObstacle: (id) =>
    set((state) => ({
      obstacles: state.obstacles.filter((obs) => obs.id !== id),
    })),

  clearObstacles: () => set({ obstacles: [] }),

  setVisibleLayers: (layers) =>
    set({ visibleLayers: new Set(layers) }),

  addVisibleLayer: (layer) =>
    set((state) => {
      const next = new Set(state.visibleLayers);
      next.add(layer);
      return { visibleLayers: next };
    }),

  removeVisibleLayer: (layer) =>
    set((state) => {
      const next = new Set(state.visibleLayers);
      next.delete(layer);
      return { visibleLayers: next };
    }),
}));
