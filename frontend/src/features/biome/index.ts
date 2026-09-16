export { biomeCatalog } from './biomeCatalog';
export { classifyBiome } from './classifyBiome';
export { sampleIcePatch, type Noise3D } from './iceField';
export {
  BIOME_WEIGHT_COUNT,
  getDominantBiomeId,
  writeBiomeWeights,
} from './biomeWeights';
export {
  getBiomeAtFace,
  getBiomeAtIntersection,
  getBiomeAtVertex,
  getBiomeIdAtVertex,
} from './biomeQuery';
export {
  BIOME_ATTRIBUTE,
  BIOME_WEIGHTS_ATTRIBUTE,
  BiomeId,
  type BiomeDefinition,
  type BiomeSample,
} from './types';

// NOTE: BiomeManager/effects/useBiomeStore are intentionally NOT re-exported here.
// This barrel is imported by Geometry.ts, which is also imported inside
// planetGeometry.worker.ts (a real Web Worker, no `window`/DOM). BiomeManager's
// effect chain pulls in browser-only code (audio, peerjs via the death feature),
// which crashes the worker with "window is not defined" if bundled into it.
// Import biomeManager/useBiomeStore/effects from their own files instead.
