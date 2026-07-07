import * as THREE from 'three';
import { BiomeId, type BiomeDefinition } from './types';

const BIOMES = [
  { id: BiomeId.Snow, key: 'snow', name: 'Snow', color: new THREE.Color('#f1f5f8'), snowAmount: 1 },
  { id: BiomeId.Rock, key: 'rock', name: 'Rock', color: new THREE.Color('#51504f'), snowAmount: 0 },
  { id: BiomeId.Ice, key: 'ice', name: 'Ice', color: new THREE.Color('#67b1c6'), snowAmount: 0 },
  { id: BiomeId.Underwater, key: 'underwater', name: 'Underwater', color: new THREE.Color('#233f52'), snowAmount: 0 },
] as const satisfies readonly BiomeDefinition[];

const biomeById = new Map<BiomeId, BiomeDefinition>(
  BIOMES.map((biome) => [biome.id, biome]),
);

export const biomeCatalog = {
  all: BIOMES as readonly BiomeDefinition[],

  get(id: BiomeId): BiomeDefinition {
    const biome = biomeById.get(id);
    if (!biome) throw new Error(`[Biome] Unknown biome id: ${id}`);
    return biome;
  },
};
