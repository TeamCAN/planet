import { planetSettings } from '@/features/planet/constants';
import { BiomeId, type BiomeSample } from './types';

export function classifyBiome(sample: BiomeSample): BiomeId {
  if (sample.elevation < planetSettings.seaLevel) return BiomeId.Underwater;
  if (sample.patch > 0.6 && sample.elevation < 20) return BiomeId.Ice;
  if (sample.elevation < planetSettings.seaLevel + 3) return BiomeId.Snow;
  if (sample.slope > 0.2) return BiomeId.Rock;
  return BiomeId.Snow;
}
