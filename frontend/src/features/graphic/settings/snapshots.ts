import type { GraphicsPresetId, GraphicsSnapshots, GraphicsValues } from './types';

export const GRAPHICS_PRESET_IDS: GraphicsPresetId[] = ['low', 'medium', 'high'];

function freeze<T extends object>(value: T): T {
  Object.values(value).forEach((child) => {
    if (child !== null && typeof child === 'object') freeze(child);
  });
  return Object.freeze(value);
}

export const GRAPHICS_SNAPSHOTS: GraphicsSnapshots = freeze({
  low: {
    schemaVersion: 1,
    values: {
      resolution: { renderScale: 0.75, maxDpr: 1 },
      particles: { density: 0.4 },
      shadows: { enabled: true, cascades: 1, mapSizes: [1024, 512, 512], maxDistance: 70 },
      postprocessing: { enabled: false, dofEnabled: false, radialBlurEnabled: false, speedLinesEnabled: false },
      water: { depthEnabled: false, depthScale: 0.5 },
    },
  },
  medium: {
    schemaVersion: 1,
    values: {
      resolution: { renderScale: 1, maxDpr: 1.5 },
      particles: { density: 0.7 },
      shadows: { enabled: true, cascades: 2, mapSizes: [2048, 1024, 1024], maxDistance: 110 },
      postprocessing: { enabled: true, dofEnabled: false, radialBlurEnabled: false, speedLinesEnabled: true },
      water: { depthEnabled: true, depthScale: 0.5 },
    },
  },
  high: {
    schemaVersion: 1,
    values: {
      resolution: { renderScale: 1, maxDpr: 2 },
      particles: { density: 1 },
      shadows: { enabled: true, cascades: 3, mapSizes: [4096, 2048, 2048], maxDistance: 150 },
      postprocessing: { enabled: true, dofEnabled: true, radialBlurEnabled: true, speedLinesEnabled: true },
      water: { depthEnabled: true, depthScale: 1 },
    },
  },
});

export function cloneGraphics(values: GraphicsValues): GraphicsValues {
  return structuredClone(values);
}

export function graphicsEqual(a: GraphicsValues, b: GraphicsValues): boolean {
  return a.resolution.renderScale === b.resolution.renderScale
    && a.resolution.maxDpr === b.resolution.maxDpr
    && a.particles.density === b.particles.density
    && a.shadows.enabled === b.shadows.enabled
    && a.shadows.cascades === b.shadows.cascades
    && a.shadows.mapSizes.every((size, index) => size === b.shadows.mapSizes[index])
    && a.shadows.maxDistance === b.shadows.maxDistance
    && a.postprocessing.enabled === b.postprocessing.enabled
    && a.postprocessing.dofEnabled === b.postprocessing.dofEnabled
    && a.postprocessing.radialBlurEnabled === b.postprocessing.radialBlurEnabled
    && a.postprocessing.speedLinesEnabled === b.postprocessing.speedLinesEnabled
    && a.water.depthEnabled === b.water.depthEnabled
    && a.water.depthScale === b.water.depthScale;
}
