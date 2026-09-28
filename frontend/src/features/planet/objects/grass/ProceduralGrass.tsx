import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { cameraProjectionMatrix, cameraViewMatrix, positionWorld, time, uv, vec3, vec4 } from 'three/tsl';
import type { BiomeId } from '@/features/biome';
import { windUniforms } from '@/features/weather/windUniforms';
import { getSharedTerrainSurfaceIndex, type TerrainSurfaceSample } from '@/features/planet/terrainSurfaceIndex';
import { InstancedPlanetObjects } from '@/global/components/canvas/helpers/InstancedPlanetObjects';

export interface ProceduralGrassProps {
  readonly terrain: readonly THREE.BufferGeometry[];
  readonly color: THREE.ColorRepresentation;
  readonly rayStartRadius: number;
  readonly seed: number;
  readonly biomes?: readonly BiomeId[];
  readonly acceptSurface?: (sample: TerrainSurfaceSample) => boolean;
  readonly minSurfaceAlignment?: number;
  readonly clusterAttempts?: number;
  readonly clusterChance?: number;
  readonly clusterRadius?: readonly [number, number];
  readonly tuftsPerCluster?: readonly [number, number];
  readonly scaleRange?: readonly [number, number];
  readonly altitude?: number;
  readonly receiveShadow?: boolean;
}

type GrassPlacementOptions = Pick<ProceduralGrassProps,
  'seed' | 'rayStartRadius' | 'biomes' | 'acceptSurface' | 'clusterAttempts' | 'clusterChance'
  | 'clusterRadius' | 'tuftsPerCluster' | 'scaleRange' | 'minSurfaceAlignment'>;

function createRandom(seed: number) {
  let state = seed;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 4294967296;
  };
}

function isGrassSurface(
  sample: TerrainSurfaceSample | null,
  allowedBiomes: ReadonlySet<BiomeId> | null,
  acceptSurface: GrassPlacementOptions['acceptSurface'],
  minSurfaceAlignment: number,
): sample is TerrainSurfaceSample {
  if (!sample || (allowedBiomes && !allowedBiomes.has(sample.biomeId)) || (acceptSurface && !acceptSurface(sample))) return false;
  const [x, y, z] = sample.position;
  const [nx, ny, nz] = sample.normal;
  return (x * nx + y * ny + z * nz) / Math.hypot(x, y, z) > minSurfaceAlignment;
}

function createGrassPlacements(terrain: readonly THREE.BufferGeometry[], options: GrassPlacementOptions) {
  const {
    seed,
    rayStartRadius,
    biomes,
    acceptSurface,
    minSurfaceAlignment = 0.75,
    clusterAttempts = 750,
    clusterChance = 0.58,
    clusterRadius = [6, 17],
    tuftsPerCluster = [18, 42],
    scaleRange = [0.75, 1.3],
  } = options;
  const random = createRandom(seed);
  const allowedBiomes = biomes ? new Set(biomes) : null;
  const surface = getSharedTerrainSurfaceIndex(terrain);
  const direction = new THREE.Vector3();
  const tangent = new THREE.Vector3();
  const bitangent = new THREE.Vector3();
  const nearby = new THREE.Vector3();
  const placements: { position: [number, number, number]; rotationY: number; scaleMultiplier: number }[] = [];

  for (let cluster = 0; cluster < clusterAttempts; cluster++) {
    const y = random() * 2 - 1;
    const angle = random() * Math.PI * 2;
    const radial = Math.sqrt(1 - y * y);
    direction.set(Math.cos(angle) * radial, y, Math.sin(angle) * radial);
    if (random() > clusterChance) continue;
    const center = surface.sample(direction.x, direction.y, direction.z, rayStartRadius);
    if (!isGrassSurface(center, allowedBiomes, acceptSurface, minSurfaceAlignment)) continue;

    tangent.set(-direction.z, 0, direction.x);
    if (tangent.lengthSq() < 0.001) tangent.set(1, 0, 0);
    tangent.normalize();
    bitangent.crossVectors(direction, tangent).normalize();
    const radius = clusterRadius[0] + random() * (clusterRadius[1] - clusterRadius[0]);
    const tuftCount = tuftsPerCluster[0] + Math.floor(random() * (tuftsPerCluster[1] - tuftsPerCluster[0]));
    const surfaceRadius = Math.hypot(...center.position);

    for (let tuft = 0; tuft < tuftCount; tuft++) {
      const distance = Math.sqrt(random()) * radius;
      const bearing = random() * Math.PI * 2;
      nearby.copy(direction)
        .addScaledVector(tangent, Math.cos(bearing) * distance / surfaceRadius)
        .addScaledVector(bitangent, Math.sin(bearing) * distance / surfaceRadius)
        .normalize();
      const sample = surface.sample(nearby.x, nearby.y, nearby.z, rayStartRadius);
      if (!isGrassSurface(sample, allowedBiomes, acceptSurface, minSurfaceAlignment) || random() < 0.12) continue;
      placements.push({
        position: sample.position,
        rotationY: random() * Math.PI * 2,
        scaleMultiplier: scaleRange[0] + random() * (scaleRange[1] - scaleRange[0]),
      });
    }
  }
  return placements;
}

function createGrassGeometry() {
  const vertices: number[] = [];
  const uvs: number[] = [];
  for (let blade = 0; blade < 5; blade++) {
    const angle = blade * Math.PI * 2 / 5;
    const spread = blade % 2 === 0 ? 0.16 : 0.11;
    const height = 1.12 + (blade % 3) * 0.14;
    const width = 0.09 + (blade % 2) * 0.02;
    const dx = Math.cos(angle);
    const dz = Math.sin(angle);
    const acrossX = -dz * width;
    const acrossZ = dx * width;
    vertices.push(
      dx * spread - acrossX, 0, dz * spread - acrossZ,
      dx * spread + acrossX, 0, dz * spread + acrossZ,
      dx * (spread + 0.19), height, dz * (spread + 0.19),
    );
    uvs.push(0, 0, 1, 0, 0.5, 1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  if (geometry.boundingSphere) geometry.boundingSphere.radius += 1.5;
  return geometry;
}

function createGrassMaterial(color: THREE.ColorRepresentation) {
  const material = new MeshStandardNodeMaterial({
    color,
    roughness: 1,
    metalness: 0,
    side: THREE.DoubleSide,
  });
  const radialUp = positionWorld.normalize();
  const tangentWind = windUniforms.direction.sub(radialUp.mul(windUniforms.direction.dot(radialUp))).normalize();
  const phase = positionWorld.dot(vec3(0.31, 0.17, 0.43));
  const sway = time.mul(2.1).add(phase).sin().mul(0.72)
    .add(time.mul(3.7).add(phase.mul(1.7)).sin().mul(windUniforms.gust).mul(0.28));
  const bend = uv().y.mul(uv().y).mul(windUniforms.strength.clamp(0, 2)).mul(sway).mul(0.42);
  const moved = positionWorld.add(tangentWind.mul(bend));
  material.vertexNode = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(moved, 1)));
  return material;
}

export function ProceduralGrass({
  terrain,
  color,
  rayStartRadius,
  seed,
  biomes,
  acceptSurface,
  minSurfaceAlignment,
  clusterAttempts,
  clusterChance,
  clusterRadius,
  tuftsPerCluster,
  scaleRange,
  altitude = 0.15,
  receiveShadow = true,
}: ProceduralGrassProps) {
  const placements = useMemo(() => createGrassPlacements(terrain, {
    seed, rayStartRadius, biomes, acceptSurface, minSurfaceAlignment, clusterAttempts, clusterChance,
    clusterRadius, tuftsPerCluster, scaleRange,
  }), [terrain, seed, rayStartRadius, biomes, acceptSurface, minSurfaceAlignment, clusterAttempts, clusterChance, clusterRadius, tuftsPerCluster, scaleRange]);
  const geometry = useMemo(() => createGrassGeometry(), []);
  const material = useMemo(() => createGrassMaterial(color), [color]);
  const meshes = useMemo(() => [{
    key: 'procedural-grass',
    geometry,
    material,
    castShadow: false,
    receiveShadow,
  }], [geometry, material, receiveShadow]);

  useEffect(() => () => {
    geometry.dispose();
    material.dispose();
  }, [geometry, material]);

  return <InstancedPlanetObjects name="procedural-grass" meshes={meshes} instances={placements} altitude={altitude} cullable />;
}
