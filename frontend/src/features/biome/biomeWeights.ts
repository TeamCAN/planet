import { classifyBiome } from './classifyBiome';
import { BiomeId, type BiomeSample } from './types';

export const BIOME_WEIGHT_COUNT = 4;

export function writeBiomeWeights(
  sample: BiomeSample,
  target: Float32Array,
  offset: number,
): void {
  target[offset + BiomeId.Snow] = 0;
  target[offset + BiomeId.Rock] = 0;
  target[offset + BiomeId.Ice] = 0;
  target[offset + BiomeId.Underwater] = 0;
  const biomeId = classifyBiome(sample);
  target[offset + (biomeId === BiomeId.Island ? BiomeId.Snow : biomeId)] = 1;
}

export function getDominantBiomeId(
  snow: number,
  rock: number,
  ice: number,
  underwater: number,
): BiomeId {
  let biomeId: BiomeId = BiomeId.Snow;
  let weight = snow;

  if (rock > weight) {
    biomeId = BiomeId.Rock;
    weight = rock;
  }
  if (ice > weight) {
    biomeId = BiomeId.Ice;
    weight = ice;
  }
  if (underwater > weight) biomeId = BiomeId.Underwater;

  return biomeId;
}
