import ProceduralPlanetObjects from '@/features/planet/objects/ProceduralPlanetObjects';
import {
  SNOWY_PLANET_OBJECT_PLACEMENT_CHANCE,
  SNOWY_PLANET_OBJECT_SAMPLE_COUNT,
  SNOWY_PLANET_OBJECT_SEED,
} from '@/features/planet/objects/snowyPlanetObjectConfig';
// 설원 행성의 절차 생성 장식 오브젝트 렌더링
export default function SnowyPlanetObjects() {
  return (
    <ProceduralPlanetObjects
      sampleCount={SNOWY_PLANET_OBJECT_SAMPLE_COUNT}
      seed={SNOWY_PLANET_OBJECT_SEED}
      placementChance={SNOWY_PLANET_OBJECT_PLACEMENT_CHANCE}
    />
  );
}
