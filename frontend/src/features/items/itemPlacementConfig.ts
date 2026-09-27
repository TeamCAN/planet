import { BiomeId } from '@/features/biome';
import { planetSettings } from '@/features/planet/constants';
import type { PlanetPlacementOptions } from '@/features/planet/objects/proceduralPlacement';

// 장식 오브젝트(1500)보다 촘촘한 격자를 써야 나무의 2/3 수준까지 아이템을 뽑을 수 있다.
export const ITEM_PLACEMENT_SAMPLE_COUNT = 4000;
export const ITEM_PLACEMENT_SEED = 20260916;
export const ITEM_PLACEMENT_CHANCE = 1;

// 나무/바위와 이만큼 떨어진 지점만 후보가 된다.
export const ITEM_AVOID_RADIUS = 14;

// ProceduralPlanetObjects의 DEFAULT_OBJECTS 가중치(나무 65 / 덤불 15 / 바위 24)에서
// 나무가 차지하는 비율. 배치 개수에 곱하면 대략적인 나무 그루 수가 된다.
const TREE_SHARE_OF_OBJECTS = 65 / (65 + 15 + 24);

// 나무 그루 수 대비 아이템 수. 최초 사양은 2/3였고, 밀도가 높다는 판단으로 그 60%인
// 2/5로 낮췄다(2/3 × 0.6 = 0.4).
const ITEM_COUNT_RATIO_TO_TREES = 2 / 5;

// 장식 배치 개수로부터 목표 슬롯 수를 뽑는다.
export function getItemSlotCount(objectPlacementCount: number): number {
  return Math.max(
    1,
    Math.round(objectPlacementCount * TREE_SHARE_OF_OBJECTS * ITEM_COUNT_RATIO_TO_TREES),
  );
}

export function getItemPlacementOptions(): PlanetPlacementOptions {
  return {
    sampleCount: ITEM_PLACEMENT_SAMPLE_COUNT,
    seed: ITEM_PLACEMENT_SEED,
    placementChance: ITEM_PLACEMENT_CHANCE,
    allowedBiomes: [BiomeId.Snow],
    rayStartRadius: planetSettings.radius + planetSettings.mountainHeight + 100,
    avoidRadius: ITEM_AVOID_RADIUS,
  };
}
