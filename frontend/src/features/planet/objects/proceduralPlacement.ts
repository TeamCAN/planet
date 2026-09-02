import * as THREE from 'three';
import { BiomeId } from '@/features/biome';
import { TerrainSurfaceIndex } from '@/features/planet/terrainSurfaceIndex';

export interface PlanetObjectPlacement {
  readonly id: string;
  readonly position: [number, number, number];
  readonly normal: [number, number, number];
  readonly random: number;
  readonly variantRandom: number;
  readonly nearIceOrWater?: boolean;
}

export interface PlanetPlacementOptions {
  readonly sampleCount: number;
  readonly seed: number;
  readonly rayStartRadius: number;
  readonly allowedBiomes: readonly BiomeId[];
  readonly placementChance?: number;
}

const placementCache = new Map<string, PlanetObjectPlacement[]>();

export function getPlanetPlacementCacheKey(options: PlanetPlacementOptions): string {
  return [
    'v2-water-clearance',
    options.sampleCount,
    options.seed,
    options.placementChance ?? 1,
    options.rayStartRadius,
    [...options.allowedBiomes].sort((a, b) => a - b).join(','),
  ].join(':');
}

export function getCachedPlanetObjectPlacements(
  options: PlanetPlacementOptions,
): PlanetObjectPlacement[] | undefined {
  return placementCache.get(getPlanetPlacementCacheKey(options));
}

export function hydratePlanetObjectPlacements(
  cacheKey: string,
  placements: PlanetObjectPlacement[],
): void {
  placementCache.set(cacheKey, placements);
}

function random01(index: number, seed: number): number {
  let value = (index + 1) ^ seed;
  value = Math.imul(value ^ (value >>> 16), 0x21f0aaad);
  value = Math.imul(value ^ (value >>> 15), 0x735a2d97);
  return ((value ^ (value >>> 15)) >>> 0) / 4294967296;
}

export function createPlanetObjectPlacements(
  geometries: readonly THREE.BufferGeometry[],
  options: PlanetPlacementOptions,
): PlanetObjectPlacement[] {
  const {
    sampleCount,
    seed,
    rayStartRadius,
    allowedBiomes,
    placementChance = 1,
  } = options;
  const cacheKey = getPlanetPlacementCacheKey(options);
  const cached = placementCache.get(cacheKey);
  if (cached) return cached;
  const allowed = new Set<BiomeId>(allowedBiomes);
  const surfaceIndex = new TerrainSurfaceIndex(geometries);
  const direction = new THREE.Vector3();
  const tangent = new THREE.Vector3();
  const bitangent = new THREE.Vector3();
  const nearbyDirection = new THREE.Vector3();
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  const placements: PlanetObjectPlacement[] = [];

  for (let index = 0; index < sampleCount; index++) {
    const y = 1 - (2 * (index + 0.5)) / sampleCount;
    const radial = Math.sqrt(Math.max(0, 1 - y * y));
    const angle = goldenAngle * index;
    direction.set(Math.cos(angle) * radial, y, Math.sin(angle) * radial);

    const random = random01(index, seed);
    if (random >= placementChance) continue;
    const sample = surfaceIndex.sample(direction.x, direction.y, direction.z, rayStartRadius);
    if (!sample || !allowed.has(sample.biomeId)) continue;

    const hasFrozenWaterWeight = (weights: readonly number[]) =>
      weights[2] > 0.12 || weights[3] > 0.12;
    let nearIceOrWater = hasFrozenWaterWeight(sample.biomeWeights);
    if (!nearIceOrWater) {
      tangent.set(-direction.z, 0, direction.x);
      if (tangent.lengthSq() < 0.01) tangent.set(1, 0, 0);
      tangent.normalize();
      bitangent.crossVectors(direction, tangent).normalize();
      const clearanceAngle = 0.055;
      for (let neighbor = 0; neighbor < 6; neighbor++) {
        const neighborAngle = neighbor * Math.PI / 3;
        nearbyDirection.copy(direction)
          .addScaledVector(tangent, Math.cos(neighborAngle) * clearanceAngle)
          .addScaledVector(bitangent, Math.sin(neighborAngle) * clearanceAngle)
          .normalize();
        const nearbySample = surfaceIndex.sample(
          nearbyDirection.x,
          nearbyDirection.y,
          nearbyDirection.z,
          rayStartRadius,
        );
        if (nearbySample && (
          nearbySample.biomeId === BiomeId.Ice
          || nearbySample.biomeId === BiomeId.Underwater
          || hasFrozenWaterWeight(nearbySample.biomeWeights)
        )) {
          nearIceOrWater = true;
          break;
        }
      }
    }

    placements.push({
      id: `${seed}-${index}`,
      position: sample.position,
      normal: sample.normal,
      random,
      variantRandom: random01(index, seed ^ 0x9e3779b9),
      nearIceOrWater,
    });
  }

  placementCache.set(cacheKey, placements);
  return placements;
}
