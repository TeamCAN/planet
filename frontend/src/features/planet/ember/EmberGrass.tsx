import { BiomeId } from '@/features/biome';
import { ProceduralGrass } from '@/features/planet/objects/grass/ProceduralGrass';
import { planetSettings } from '@/features/planet/constants';
import { getEmberTerrainChunks } from './emberTerrain';

const GRASS_BIOMES = [BiomeId.GoldenMeadow, BiomeId.AutumnForest, BiomeId.Lakeshore] as const;

export default function EmberGrass() {
  return <ProceduralGrass
    terrain={getEmberTerrainChunks()}
    color="#b99a56"
    rayStartRadius={planetSettings.radius + planetSettings.mountainHeight + 100}
    seed={0x51a7b83}
    biomes={GRASS_BIOMES}
    clusterAttempts={1350}
    clusterChance={0.72}
    tuftsPerCluster={[22, 46]}
    scaleRange={[0.78, 1.16]}
    receiveShadow
  />;
}
