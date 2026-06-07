import { trait } from 'koota';
import { ObstacleLayer } from '@/features/ui/stores/types';

export const ObstacleRef = trait(() => ({
  id: '',
  size: [1, 1, 1] as [number, number, number],
  type: '',
  layer: ObstacleLayer.Default as ObstacleLayer,
}));
