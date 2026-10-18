import type { ReferenceBroadleafOptions } from '../geometry/referenceBroadleaf';

export interface BroadleafPreset {
  readonly key: string;
  readonly weight: number;
  readonly scale: number;
  readonly geometry: ReferenceBroadleafOptions;
}

export const BROADLEAF_PRESETS = [
  {
    key: 'broadleaf-balanced',
    weight: 4,
    scale: 0.143,
    geometry: {
      seed: 0x6d2b79f5,
      architecture: 'spiral',
      heightScale: 1,
      canopyHorizontalScale: 1,
      canopyVerticalScale: 1,
      leafDensity: 1,
      trunkRadiusScale: 1,
    },
  },
  {
    key: 'broadleaf-wide',
    weight: 3,
    scale: 0.122,
    geometry: {
      seed: 0x91e10da5,
      architecture: 'tiered',
      heightScale: 0.93,
      canopyHorizontalScale: 1.1,
      canopyVerticalScale: 0.96,
      leafDensity: 1.06,
      trunkRadiusScale: 1.08,
    },
  },
  {
    key: 'broadleaf-tall',
    weight: 3,
    scale: 0.103,
    geometry: {
      seed: 0xc2b2ae35,
      architecture: 'columnar',
      heightScale: 1.1,
      canopyHorizontalScale: 0.91,
      canopyVerticalScale: 1.04,
      leafDensity: 0.98,
      trunkRadiusScale: 0.92,
    },
  },
  {
    key: 'broadleaf-young',
    weight: 2,
    scale: 0.117,
    geometry: {
      seed: 0x27d4eb2f,
      architecture: 'alternate',
      heightScale: 0.96,
      canopyHorizontalScale: 0.94,
      canopyVerticalScale: 0.96,
      leafDensity: 0.92,
      trunkRadiusScale: 0.86,
    },
  },
] as const satisfies readonly BroadleafPreset[];

export const DEFAULT_BROADLEAF_PRESET = BROADLEAF_PRESETS[0];

export function findBroadleafPreset(key: string | undefined) {
  return BROADLEAF_PRESETS.find((preset) => preset.key === key)
    ?? DEFAULT_BROADLEAF_PRESET;
}
