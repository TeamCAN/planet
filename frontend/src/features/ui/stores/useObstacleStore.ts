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

// Zustand store tracking obstacles in the world (for minimap rendering, collision, etc.) and which
// obstacle layers are currently visible/filterable.
export const useObstacleStore = create<ObstacleState>((set) => ({
  obstacles: [],
  // All layers are visible by default.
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

  // Appends a new obstacle to the list.
  addObstacle: (obstacle) =>
    set((state) => ({
      obstacles: [...state.obstacles, obstacle],
    })),

  // Updates the position of the obstacle matching the given id, leaving others unchanged.
  updateObstacle: (id, position) =>
    set((state) => ({
      obstacles: state.obstacles.map((obs) =>
        obs.id === id ? { ...obs, position } : obs
      ),
    })),

  // Removes the obstacle matching the given id from the list.
  removeObstacle: (id) =>
    set((state) => ({
      obstacles: state.obstacles.filter((obs) => obs.id !== id),
    })),

  clearObstacles: () => set({ obstacles: [] }),

  // Replaces the set of visible layers wholesale.
  setVisibleLayers: (layers) =>
    set({ visibleLayers: new Set(layers) }),

  // Adds a single layer to the visible set without affecting the others.
  addVisibleLayer: (layer) =>
    set((state) => {
      const next = new Set(state.visibleLayers);
      next.add(layer);
      return { visibleLayers: next };
    }),

  // Removes a single layer from the visible set without affecting the others.
  removeVisibleLayer: (layer) =>
    set((state) => {
      const next = new Set(state.visibleLayers);
      next.delete(layer);
      return { visibleLayers: next };
    }),
}));
