import * as THREE from 'three';
import { getBiomeAtIntersection, type BiomeId } from '@/features/biome';

export interface PlanetObjectPlacement {
  readonly id: string;
  readonly position: [number, number, number];
  readonly normal: [number, number, number];
  readonly random: number;
  readonly variantRandom: number;
}

export interface PlanetPlacementOptions {
  readonly sampleCount: number;
  readonly seed: number;
  readonly rayStartRadius: number;
  readonly allowedBiomes: readonly BiomeId[];
  readonly placementChance?: number;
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
  const allowed = new Set<BiomeId>(allowedBiomes);
  const meshes = geometries.map((geometry) => new THREE.Mesh(geometry));
  const raycaster = new THREE.Raycaster();

  raycaster.near = 0;
  raycaster.far = rayStartRadius;
  const origin = new THREE.Vector3();
  const direction = new THREE.Vector3();
  const inward = new THREE.Vector3();
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  const placements: PlanetObjectPlacement[] = [];

  for (let index = 0; index < sampleCount; index++) {
    const y = 1 - (2 * (index + 0.5)) / sampleCount;
    const radial = Math.sqrt(Math.max(0, 1 - y * y));
    const angle = goldenAngle * index;
    direction.set(Math.cos(angle) * radial, y, Math.sin(angle) * radial);
    origin.copy(direction).multiplyScalar(rayStartRadius);
    inward.copy(direction).negate();
    raycaster.set(origin, inward);

    const hit = raycaster.intersectObjects(meshes, false)[0];
    if (!hit) continue;
    const biome = getBiomeAtIntersection(hit);
    if (!biome || !allowed.has(biome.id)) continue;

    const random = random01(index, seed);
    if (random >= placementChance) continue;

    placements.push({
      id: `${seed}-${index}`,
      position: hit.point.toArray(),
      normal: hit.face
        ? hit.face.normal.clone()
            .transformDirection(hit.object.matrixWorld)
            .toArray()
        : direction.toArray(),
      random,
      variantRandom: random01(index, seed ^ 0x9e3779b9),
    });
  }

  return placements;
}
