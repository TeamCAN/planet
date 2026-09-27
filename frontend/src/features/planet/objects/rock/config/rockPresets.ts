import type { ProceduralRockOptions } from '../geometry/proceduralRock';

export interface RockPreset {
  readonly key: string;
  readonly weight: number;
  readonly scale: number;
  readonly scaleRange: readonly [number, number];
  readonly snowCoverage: number;
  readonly altitude: number;
  readonly geometry: ProceduralRockOptions;
}

export const ROCK_PRESETS = [
  {
    key: 'rock-boulder',
    weight: 5,
    scale: 1,
    scaleRange: [0.48, 1.55],
    snowCoverage: 0.76,
    altitude: -0.32,
    geometry: {
      seed: 0x243f6a88,
      shape: 'boulder',
      width: 4.6,
      height: 3.25,
      depth: 4,
      irregularity: 0.28,
      detail: 2,
      pieceCount: 1,
      palette: 0,
    },
  },
  {
    key: 'rock-slab',
    weight: 4,
    scale: 1,
    scaleRange: [0.62, 1.65],
    snowCoverage: 0.8,
    altitude: -0.2,
    geometry: {
      seed: 0x85a308d3,
      shape: 'slab',
      width: 9.5,
      height: 1.35,
      depth: 5.4,
      irregularity: 0.14,
      detail: 2,
      pieceCount: 1,
      palette: 1,
    },
  },
  {
    key: 'rock-spire',
    weight: 2,
    scale: 1,
    scaleRange: [0.72, 1.5],
    snowCoverage: 0.62,
    altitude: -0.45,
    geometry: {
      seed: 0x13198a2e,
      shape: 'spire',
      width: 3.6,
      height: 10.5,
      depth: 3.1,
      irregularity: 0.25,
      detail: 2,
      pieceCount: 1,
      palette: 2,
    },
  },
  {
    key: 'rock-mound',
    weight: 3,
    scale: 1,
    scaleRange: [0.68, 1.42],
    snowCoverage: 0.74,
    altitude: -0.35,
    geometry: {
      seed: 0x03707344,
      shape: 'mound',
      width: 8.2,
      height: 4.8,
      depth: 7.4,
      irregularity: 0.24,
      detail: 2,
      pieceCount: 5,
      palette: 3,
    },
  },
  {
    key: 'rock-cluster',
    weight: 4,
    scale: 1,
    scaleRange: [0.52, 1.4],
    snowCoverage: 0.7,
    altitude: -0.38,
    geometry: {
      seed: 0xa4093822,
      shape: 'cluster',
      width: 10.5,
      height: 5.8,
      depth: 8.5,
      irregularity: 0.27,
      detail: 1,
      pieceCount: 6,
      palette: 4,
    },
  },
  {
    key: 'rock-glacial',
    weight: 1,
    scale: 1,
    scaleRange: [0.8, 1.35],
    snowCoverage: 0.48,
    altitude: -0.55,
    geometry: {
      seed: 0x299f31d0,
      shape: 'glacial',
      width: 10.8,
      height: 6.8,
      depth: 9.6,
      irregularity: 0.12,
      detail: 2,
      pieceCount: 6,
      palette: 5,
    },
  },
  {
    key: 'rock-glacial-massif',
    weight: 1,
    scale: 1,
    scaleRange: [0.86, 1.22],
    snowCoverage: 0.54,
    altitude: -0.72,
    geometry: {
      seed: 0x082efa98,
      shape: 'glacial',
      width: 19,
      height: 11.5,
      depth: 16.5,
      irregularity: 0.1,
      detail: 2,
      pieceCount: 9,
      palette: 5,
    },
  },
] as const satisfies readonly RockPreset[];

export const AUTUMN_ROCK_PRESETS: readonly RockPreset[] = ROCK_PRESETS
  .filter((preset) => preset.geometry.shape !== 'glacial')
  .map((preset) => ({
    ...preset,
    key: `autumn-${preset.key}`,
    snowCoverage: 0,
    geometry: {
      ...preset.geometry,
      seed: preset.geometry.seed ^ 0x4a338811,
      paletteColors: { low: '#655d50', high: '#9b8870' },
    },
  }));

export function findRockPreset(key: string | undefined) {
  return [...ROCK_PRESETS, ...AUTUMN_ROCK_PRESETS].find((preset) => preset.key === key) ?? ROCK_PRESETS[0];
}
