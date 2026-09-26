import type { ProceduralBushOptions } from '../geometry/proceduralBush';

export interface BushPreset {
  readonly key: string;
  readonly weight: number;
  readonly scale: number;
  readonly geometry: ProceduralBushOptions;
  readonly snowCoverage?: number;
}

export const BUSH_PRESETS = [
  {
    key: 'bush-rounded',
    weight: 4,
    scale: 0.105,
    geometry: {
      seed: 0x9e3779b9,
      architecture: 'rounded',
      width: 44,
      height: 39,
      branchCount: 10,
      leafDensity: 1,
      palette: 0,
    },
  },
  {
    key: 'bush-spreading',
    weight: 3,
    scale: 0.1,
    geometry: {
      seed: 0x85ebca6b,
      architecture: 'spreading',
      width: 56,
      height: 32,
      branchCount: 11,
      leafDensity: 1.04,
      palette: 1,
    },
  },
  {
    key: 'bush-upright',
    weight: 3,
    scale: 0.1,
    geometry: {
      seed: 0xc2b2ae35,
      architecture: 'upright',
      width: 34,
      height: 50,
      branchCount: 9,
      leafDensity: 0.96,
      palette: 2,
    },
  },
] as const satisfies readonly BushPreset[];

export const AUTUMN_BUSH_PRESETS: readonly BushPreset[] = BUSH_PRESETS.map((preset, index) => ({
  ...preset,
  key: `autumn-${preset.key}`,
  snowCoverage: 0,
  geometry: {
    ...preset.geometry,
    seed: preset.geometry.seed ^ 0x77662211,
    paletteColors: index === 0
      ? ['#ac5b32', '#d07835', '#e69d42']
      : index === 1
        ? ['#c18539', '#dca445', '#ebbf57']
        : ['#8e4934', '#ad5b39', '#c67242'],
  },
}));

export function findBushPreset(key: string | undefined) {
  return [...BUSH_PRESETS, ...AUTUMN_BUSH_PRESETS].find((preset) => preset.key === key) ?? BUSH_PRESETS[0];
}
