import { BiomeId } from '@/features/biome';
import { planetSettings } from '@/features/planet/constants';
import type { PlanetPlacementOptions } from './proceduralPlacement';

export const SNOWY_PLANET_OBJECT_SAMPLE_COUNT = 6000;
export const SNOWY_PLANET_OBJECT_SEED = 20260704;
export const SNOWY_PLANET_OBJECT_PLACEMENT_CHANCE = 0.1875;
export const SNOWY_PLANET_BIOME_PLACEMENT_CHANCES = {
  [BiomeId.Island]: 1,
} satisfies Partial<Record<BiomeId, number>>;

export function getSnowyPlanetPlacementOptions(): PlanetPlacementOptions {
  return {
    sampleCount: SNOWY_PLANET_OBJECT_SAMPLE_COUNT,
    seed: SNOWY_PLANET_OBJECT_SEED,
    placementChance: SNOWY_PLANET_OBJECT_PLACEMENT_CHANCE,
    biomePlacementChances: SNOWY_PLANET_BIOME_PLACEMENT_CHANCES,
    allowedBiomes: [BiomeId.Snow, BiomeId.Island],
    rayStartRadius: planetSettings.radius + planetSettings.mountainHeight + 100,
  };
}
