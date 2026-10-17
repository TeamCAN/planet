export { SnowDepthField, type SnowDepthFieldConfig } from './depth/SnowDepthField';
export { SnowSurfaceProvider } from './rendering/SnowSurfaceProvider';
export { getSnowShellChunks, sampleSnowSurfaceRadius, type SnowGeometryConfig, type SnowShellChunk } from './geometry/SnowGeometry';
export { default as SnowShellRenderer } from './rendering/SnowShellRenderer';
export {
  createSnowImpactHillData,
  getSnowImpactHillRestoreAreas,
  getSnowImpactHillRadialNoise,
  getSnowImpactHillVisuals,
  IMPACT_HILL_ANGULAR_SEGMENTS,
  IMPACT_HILL_RADIAL_CELLS,
  isSnowImpactHillCellCarved,
  serializeSnowImpactHill,
  useSnowImpactHillStore,
} from './impact/SnowImpactHillStore';
export type { SnowImpactHillData } from './impact/SnowImpactHillStore';
export { default as SnowImpactHillRenderer } from './impact/SnowImpactHillRenderer';
export { attachSnowableAttribute } from './geometry/SnowableAttribute';
export { SnowChunkStore, SNOW_CHUNK_RES } from './depth/SnowChunkStore';
export { snowShellSettings } from './config/constants';
