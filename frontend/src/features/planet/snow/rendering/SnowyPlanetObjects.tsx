import ProceduralPlanetObjects from '@/features/planet/objects/ProceduralPlanetObjects';
import {
  SNOWY_PLANET_OBJECT_PLACEMENT_CHANCE,
  SNOWY_PLANET_BIOME_PLACEMENT_CHANCES,
  SNOWY_PLANET_OBJECT_SAMPLE_COUNT,
  SNOWY_PLANET_OBJECT_SEED,
} from '@/features/planet/objects/snowyPlanetObjectConfig';
// 설원 행성의 절차 생성 장식 오브젝트 렌더링
interface SnowyPlanetObjectsProps {
  treeScaleMultiplier?: number;
  treeDensity?: number;
  treeClusterStrength?: number;
  treeVariantMix?: 'default' | 'miniature';
  bushScaleMultiplier?: number;
  bushDensity?: number;
  rockScaleMultiplier?: number;
  rockDensity?: number;
  objectZoneStrength?: number;
  colliders?: boolean;
}

export default function SnowyPlanetObjects({
  treeScaleMultiplier = 1,
  treeDensity = 1,
  treeClusterStrength = 0,
  treeVariantMix = 'default',
  bushScaleMultiplier = 1,
  bushDensity = 1,
  rockScaleMultiplier = 1,
  rockDensity = 1,
  objectZoneStrength = 0,
  colliders = true,
}: SnowyPlanetObjectsProps) {
  return (
    <ProceduralPlanetObjects
      sampleCount={SNOWY_PLANET_OBJECT_SAMPLE_COUNT}
      seed={SNOWY_PLANET_OBJECT_SEED}
      placementChance={SNOWY_PLANET_OBJECT_PLACEMENT_CHANCE}
      biomePlacementChances={SNOWY_PLANET_BIOME_PLACEMENT_CHANCES}
      treeScaleMultiplier={treeScaleMultiplier}
      treeDensity={treeDensity}
      treeClusterStrength={treeClusterStrength}
      treeVariantMix={treeVariantMix}
      bushScaleMultiplier={bushScaleMultiplier}
      bushDensity={bushDensity}
      rockScaleMultiplier={rockScaleMultiplier}
      rockDensity={rockDensity}
      objectZoneStrength={objectZoneStrength}
      colliders={colliders}
    />
  );
}
