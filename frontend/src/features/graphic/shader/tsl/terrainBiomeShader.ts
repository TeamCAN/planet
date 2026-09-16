import { attribute, color, Fn } from 'three/tsl';
import { BiomeId, biomeCatalog } from '@/features/biome';

export function createTerrainBiomeColorNode() {
  const snowColor = color(biomeCatalog.get(BiomeId.Snow).color);
  const rockColor = color(biomeCatalog.get(BiomeId.Rock).color);
  const underwaterColor = color(biomeCatalog.get(BiomeId.Underwater).color);

  return Fn(() => {
    const weights = attribute('biomeWeights', 'vec4').max(0);
    const snowDominant = weights.x.greaterThanEqual(weights.y)
      .and(weights.x.greaterThanEqual(weights.z))
      .and(weights.x.greaterThanEqual(weights.w));
    const rockDominant = weights.y.greaterThanEqual(weights.z)
      .and(weights.y.greaterThanEqual(weights.w));
    const secondSnowDominant = weights.z.greaterThanEqual(weights.w);

    return snowDominant.select(
      snowColor,
      rockDominant.select(rockColor, secondSnowDominant.select(snowColor, underwaterColor)),
    );
  })();
}
