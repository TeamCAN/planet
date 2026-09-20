import { BiomeId } from '@/features/biome';
import { planetSettings } from '@/features/planet/constants';
import type { PlanetPlacementOptions } from '@/features/planet/objects/proceduralPlacement';
import {
  SNOWY_PLANET_OBJECT_PLACEMENT_CHANCE,
  SNOWY_PLANET_OBJECT_SAMPLE_COUNT,
  SNOWY_PLANET_OBJECT_SEED,
} from '@/features/planet/objects/snowyPlanetObjectConfig';

// 아이템 후보 격자는 나무/바위와 "같은" 황금각 격자를 쓴다.
// sampleCount가 같아야 인덱스 해시만으로 점유 판정이 성립하므로 값을 공유한다.
export const ITEM_PLACEMENT_SAMPLE_COUNT = SNOWY_PLANET_OBJECT_SAMPLE_COUNT;
export const ITEM_PLACEMENT_SEED = 20260916;
export const ITEM_PLACEMENT_CHANCE = 0.3;

// 후보 중 실제로 사용할 슬롯 수 (맵 전체에 고르게 분산)
export const ITEM_SLOT_COUNT = 28;

export function getItemPlacementOptions(): PlanetPlacementOptions {
  return {
    sampleCount: ITEM_PLACEMENT_SAMPLE_COUNT,
    seed: ITEM_PLACEMENT_SEED,
    placementChance: ITEM_PLACEMENT_CHANCE,
    allowedBiomes: [BiomeId.Snow],
    rayStartRadius: planetSettings.radius + planetSettings.mountainHeight + 100,
    occupiedBy: {
      seed: SNOWY_PLANET_OBJECT_SEED,
      chance: SNOWY_PLANET_OBJECT_PLACEMENT_CHANCE,
    },
  };
}
