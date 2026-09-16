import * as THREE from 'three';
import { BiomeId, type BiomeDefinition } from './types';
import { snowGlobePalette } from '@/features/graphic/visualPalette';

// Static list of all known biome definitions, keyed by BiomeId, with display data used for rendering/logging.
const BIOMES = [
  { id: BiomeId.Snow, key: 'snow', name: 'Snow', color: new THREE.Color(snowGlobePalette.snow), snowAmount: 1 },
  { id: BiomeId.Rock, key: 'rock', name: 'Rock', color: new THREE.Color(snowGlobePalette.rock), snowAmount: 0 },
  { id: BiomeId.Ice, key: 'ice', name: 'Ice', color: new THREE.Color(snowGlobePalette.ice), snowAmount: 0 },
  { id: BiomeId.Underwater, key: 'underwater', name: 'Underwater', color: new THREE.Color(snowGlobePalette.snow), snowAmount: 0 },
  { id: BiomeId.Island, key: 'island', name: 'Island', color: new THREE.Color(snowGlobePalette.snow), snowAmount: 1 },
] as const satisfies readonly BiomeDefinition[];

// Index BIOMES by id for O(1) lookups.
const biomeById = new Map<BiomeId, BiomeDefinition>(
  BIOMES.map((biome) => [biome.id, biome]),
);

// Public accessor for biome data: exposes the full list and a safe lookup-by-id.
export const biomeCatalog = {
  all: BIOMES as readonly BiomeDefinition[],

  get(id: BiomeId): BiomeDefinition {
    const biome = biomeById.get(id);
    if (!biome) throw new Error(`[Biome] Unknown biome id: ${id}`);
    return biome;
  },
};
