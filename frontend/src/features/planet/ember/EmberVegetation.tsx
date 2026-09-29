import { BiomeId } from '@/features/biome';
import ProceduralPlanetObjects, {
  WinterTreeBatch,
  WinterBushBatch,
  WinterRockBatch,
  type ProceduralObjectDefinition,
} from '@/features/planet/objects/ProceduralPlanetObjects';
import { AUTUMN_BROADLEAF_PRESETS } from '@/features/planet/objects/tree/config/broadleafPresets';
import { AUTUMN_BUSH_PRESETS } from '@/features/planet/objects/bush/config/bushPresets';
import { AUTUMN_ROCK_PRESETS } from '@/features/planet/objects/rock/config/rockPresets';
import { EMBER_TERRAIN_SEED, getEmberTerrainChunks } from './emberTerrain';

const ALLOWED_BIOMES = [BiomeId.AutumnForest, BiomeId.GoldenMeadow, BiomeId.Rock] as const;
const BIOME_CHANCES = {
  [BiomeId.AutumnForest]: 0.31,
  [BiomeId.GoldenMeadow]: 0.12,
  [BiomeId.Rock]: 0.17,
};
const OBJECTS: readonly ProceduralObjectDefinition[] = [
  {
    key: 'winter-tree', weight: 64,
    variants: AUTUMN_BROADLEAF_PRESETS.map(({ key, weight }) => ({ key, weight })),
    renderBatch: WinterTreeBatch,
  },
  {
    key: 'winter-bush', weight: 18,
    variants: AUTUMN_BUSH_PRESETS.map(({ key, weight }) => ({ key, weight })),
    renderBatch: WinterBushBatch,
  },
  {
    key: 'winter-rock', weight: 22,
    variants: AUTUMN_ROCK_PRESETS.map(({ key, weight }) => ({ key, weight })),
    renderBatch: WinterRockBatch,
  },
];

export default function EmberVegetation({ colliders = true }: { colliders?: boolean }) {
  return <ProceduralPlanetObjects
    terrain={getEmberTerrainChunks()}
    terrainCacheKey={EMBER_TERRAIN_SEED}
    allowedBiomes={ALLOWED_BIOMES}
    biomePlacementChances={BIOME_CHANCES}
    sampleCount={6000}
    seed={0x4e8b371a}
    objects={OBJECTS}
    colliders={colliders}
  />;
}
