import { trait } from 'koota';
import { ObstacleLayer } from '@/features/ui/stores/types';

// Holds obstacle metadata (id, dimensions, type, layer) used for placement/collision/UI logic
export const ObstacleRef = trait(() => ({
  id: '',
  size: [1, 1, 1] as [number, number, number],
  type: '',
  layer: ObstacleLayer.Default as ObstacleLayer,
}));
