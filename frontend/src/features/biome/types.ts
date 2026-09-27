import type * as THREE from 'three';

export const BIOME_ATTRIBUTE = 'biomeId';
export const BIOME_WEIGHTS_ATTRIBUTE = 'biomeWeights';

export const BiomeId = {
  Snow: 0,
  Rock: 1,
  Ice: 2,
  Underwater: 3,
  Island: 4,
  AutumnForest: 5,
  GoldenMeadow: 6,
  Lakeshore: 7,
} as const;

export type BiomeId = (typeof BiomeId)[keyof typeof BiomeId];

export interface BiomeDefinition {
  readonly id: BiomeId;
  readonly key: string;
  readonly name: string;
  readonly color: THREE.Color;
  readonly snowAmount: number;
}

export interface BiomeSample {
  readonly elevation: number;
  readonly slope: number;
  readonly patch: number;
  readonly isIsland?: boolean;
}
