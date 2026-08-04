import type * as THREE from 'three';

export const BIOME_ATTRIBUTE = 'biomeId';

export const BiomeId = {
  Snow: 0,
  Rock: 1,
  Ice: 2,
  ImpactHill: 3,
  Underwater: 4,
} as const;

export type BiomeId = (typeof BiomeId)[keyof typeof BiomeId];

export interface BiomeDefinition {
  readonly id: BiomeId;
  readonly key: string;
  readonly name: string;
  readonly color: THREE.Color;
  readonly snowAmount: number;
  readonly scorePerUnit?: number;
  readonly scoreColorRange?: readonly [THREE.Color, THREE.Color];
}

export interface BiomeSample {
  readonly elevation: number;
  readonly slope: number;
  readonly patch: number;
}
