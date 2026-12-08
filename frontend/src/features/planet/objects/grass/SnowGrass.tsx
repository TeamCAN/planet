import { useMemo } from 'react';
import { BiomeId } from '@/features/biome';
import { snowGlobePalette } from '@/features/graphic/visualPalette';
import Geometry from '@/features/planet/Geometry';
import { planetSettings } from '@/features/planet/constants';
import type { TerrainSurfaceSample } from '@/features/planet/terrainSurfaceIndex';
import { ProceduralGrass } from './ProceduralGrass';

const SNOW_GRASS_BIOMES = [BiomeId.Snow];
const acceptsSnow = (sample: TerrainSurfaceSample) => sample.biomeWeights[0] >= 0.7;

export function SnowGrass() {
  const terrain = useMemo(() => new Geometry().snowyPlanetGeometry, []);
  return (
    <ProceduralGrass
      terrain={terrain}
      color={snowGlobePalette.snow}
      rayStartRadius={planetSettings.radius + planetSettings.mountainHeight + 100}
      seed={0x5a07f1}
      biomes={SNOW_GRASS_BIOMES}
      acceptSurface={acceptsSnow}
      receiveShadow
    />
  );
}
