import { BiomeId } from '@/features/biome';
import { planetSettings } from '@/features/planet/constants';
import type { PlanetPlacementOptions } from './proceduralPlacement';

export const SNOWY_PLANET_OBJECT_SAMPLE_COUNT = 1500;
export const SNOWY_PLANET_OBJECT_SEED = 20260704;
export const SNOWY_PLANET_OBJECT_PLACEMENT_CHANCE = 0.75;

export function getSnowyPlanetPlacementOptions(): PlanetPlacementOptions {
  return {
    sampleCount: SNOWY_PLANET_OBJECT_SAMPLE_COUNT,
    seed: SNOWY_PLANET_OBJECT_SEED,
    placementChance: SNOWY_PLANET_OBJECT_PLACEMENT_CHANCE,
    allowedBiomes: [BiomeId.Snow],
    rayStartRadius: planetSettings.radius + planetSettings.mountainHeight + 100,
  };
}
