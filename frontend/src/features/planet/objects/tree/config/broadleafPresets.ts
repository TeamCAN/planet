import type { ReferenceBroadleafOptions } from '../geometry/referenceBroadleaf';

export interface BroadleafPreset {
  readonly key: string;
  readonly weight: number;
  readonly scale: number;
  readonly geometry: ReferenceBroadleafOptions;
  readonly snowCoverage?: number;
  readonly woodColor?: string;
}

const AUTUMN_PALETTES = [
  ['#a94727', '#c76029', '#df7b31'],
  ['#bf5b24', '#dc792d', '#ee9a37'],
  ['#d6842e', '#edaa37', '#f5c04d'],
  ['#dca13a', '#edba4a', '#f6cf64'],
  ['#91442d', '#b95631', '#d46b36'],
] as const;

export const AUTUMN_BROADLEAF_PRESETS: readonly BroadleafPreset[] = [
  {
    key: 'autumn-maple', weight: 5, scale: 0.14, snowCoverage: 0, woodColor: '#69442d',
    geometry: {
      seed: 0xa771f0a1, architecture: 'tiered', heightScale: 0.95,
      canopyHorizontalScale: 1.22, canopyVerticalScale: 0.91,
      leafDensity: 1.05, trunkRadiusScale: 1.05, canopyPalettes: AUTUMN_PALETTES,
    },
  },
  {
    key: 'autumn-golden', weight: 4, scale: 0.13, snowCoverage: 0, woodColor: '#715038',
    geometry: {
      seed: 0xb62970e3, architecture: 'columnar', heightScale: 1.06,
      canopyHorizontalScale: 0.91, canopyVerticalScale: 1.08,
      leafDensity: 0.98, trunkRadiusScale: 0.9,
      canopyPalettes: [AUTUMN_PALETTES[2], AUTUMN_PALETTES[3]],
    },
  },
  {
    key: 'autumn-russet', weight: 2, scale: 0.12, snowCoverage: 0, woodColor: '#5d3d2c',
    geometry: {
      seed: 0xc541c03d, architecture: 'alternate', heightScale: 0.98,
      canopyHorizontalScale: 1.06, canopyVerticalScale: 0.94,
      leafDensity: 0.76, trunkRadiusScale: 1,
      canopyPalettes: [AUTUMN_PALETTES[0], AUTUMN_PALETTES[1], AUTUMN_PALETTES[4]],
    },
  },
];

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
  return [...BROADLEAF_PRESETS, ...AUTUMN_BROADLEAF_PRESETS].find((preset) => preset.key === key)
    ?? DEFAULT_BROADLEAF_PRESET;
}
