import type { GraphicsSnapshots, GraphicsValues } from './types';
import { GRAPHICS_PRESET_IDS } from './snapshots';

function object(value: unknown, keys: string[], path: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${path}: 객체 필요`);
  const record = value as Record<string, unknown>;
  if (Object.keys(record).length !== keys.length || keys.some((key) => !Object.hasOwn(record, key))) {
    throw new Error(`${path}: 필드 누락 또는 알 수 없는 필드`);
  }
  return record;
}

function number(value: unknown, min: number, max: number, path: string): void {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    throw new Error(`${path}: ${min}–${max} 범위의 유한수 필요`);
  }
}

function oneOf(value: unknown, choices: number[], path: string): void {
  if (typeof value !== 'number' || !choices.includes(value)) throw new Error(`${path}: 허용되지 않은 값`);
}

export function validateGraphicsSettings(value: unknown): asserts value is GraphicsValues {
  const root = object(value, ['resolution', 'particles', 'shadows', 'postprocessing', 'water'], 'graphics');
  const resolution = object(root.resolution, ['renderScale', 'maxDpr'], 'resolution');
  number(resolution.renderScale, 0.5, 1, 'renderScale');
  oneOf(resolution.maxDpr, [1, 1.5, 2], 'maxDpr');
  const particles = object(root.particles, ['density'], 'particles');
  number(particles.density, 0.25, 1, 'density');
  const shadows = object(root.shadows, ['enabled', 'cascades', 'mapSizes', 'maxDistance'], 'shadows');
  oneOf(shadows.cascades, [1, 2, 3], 'cascades');
  number(shadows.maxDistance, 30, 200, 'maxDistance');
  if (!Array.isArray(shadows.mapSizes) || shadows.mapSizes.length !== 3) throw new Error('mapSizes: 3개 필요');
  for (const size of shadows.mapSizes) oneOf(size, [512, 1024, 2048, 4096], 'mapSizes');
  const post = object(root.postprocessing, ['enabled', 'dofEnabled', 'radialBlurEnabled', 'speedLinesEnabled'], 'postprocessing');
  const water = object(root.water, ['depthEnabled', 'depthScale'], 'water');
  oneOf(water.depthScale, [0.25, 0.5, 0.75, 1], 'depthScale');
  for (const flag of [shadows.enabled, ...Object.values(post), water.depthEnabled]) {
    if (typeof flag !== 'boolean') throw new Error('활성화 설정: boolean 필요');
  }
}

export function parseGraphicsSnapshots(json: string): GraphicsSnapshots {
  const file = object(JSON.parse(json), ['schemaVersion', 'snapshots'], 'file');
  if (file.schemaVersion !== 1) throw new Error('지원하지 않는 snapshot 버전');
  const snapshots = object(file.snapshots, GRAPHICS_PRESET_IDS, 'snapshots');
  const parsed = {} as GraphicsSnapshots;
  const legacyDensities = { low: 0.4, medium: 0.7, high: 1 } as const;
  for (const id of GRAPHICS_PRESET_IDS) {
    const snapshot = object(snapshots[id], ['schemaVersion', 'values'], id);
    if (snapshot.schemaVersion !== 1) throw new Error(`${id}: 지원하지 않는 snapshot 버전`);
    const legacyValues = snapshot.values;
    const values = legacyValues && typeof legacyValues === 'object' && !Array.isArray(legacyValues)
      && !Object.hasOwn(legacyValues, 'particles')
      ? { ...legacyValues, particles: { density: legacyDensities[id] } }
      : legacyValues;
    validateGraphicsSettings(values);
    parsed[id] = { schemaVersion: 1, values: structuredClone(values) };
  }
  return parsed;
}
