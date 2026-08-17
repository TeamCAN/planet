import type { ProceduralBushOptions } from '../geometry/proceduralBush';

export interface BushPreset {
  readonly key: string;
  readonly weight: number;
  readonly scale: number;
  readonly geometry: ProceduralBushOptions;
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

export function findBushPreset(key: string | undefined) {
  return BUSH_PRESETS.find((preset) => preset.key === key) ?? BUSH_PRESETS[0];
}
