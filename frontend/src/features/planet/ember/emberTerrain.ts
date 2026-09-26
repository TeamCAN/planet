import * as THREE from 'three';
import alea from 'alea';
import { createNoise3D } from 'simplex-noise';
import { BiomeId } from '@/features/biome';
import { planetSettings } from '@/features/planet/constants';
import { splitGeometryIntoSphericalSubchunks } from '@/features/planet/sphericalSubchunkGeometry';
import { createTerrainProfile } from '@/features/planet/terrainElevation';
import { bakePlanetBounceMap, type PlanetBounceMapData } from '@/features/planet/planetBounceMapData';

export const EMBER_TERRAIN_SEED = 'ember-autumn-terrain-v1';

const radius = planetSettings.radius;
const seaLevel = planetSettings.seaLevel;
const forestNoise = createNoise3D(alea(`${EMBER_TERRAIN_SEED}-forest`));
const terrainSampler = createTerrainProfile(EMBER_TERRAIN_SEED, `${EMBER_TERRAIN_SEED}-lakes`, false);
export const emberTerrainPalette = {
  forest: new THREE.Color('#98603d'),
  meadow: new THREE.Color('#b69a55'),
  rock: new THREE.Color('#81796c'),
  shore: new THREE.Color('#766447'),
  underwater: new THREE.Color('#525c50'),
};

export function sampleEmberElevation(x: number, y: number, z: number): number {
  return terrainSampler(x, y, z);
}

export function classifyEmberBiome(elevation: number, slope: number, x: number, y: number, z: number): BiomeId {
  if (elevation < seaLevel) return BiomeId.Underwater;
  if (elevation < seaLevel + 2.4) return BiomeId.Lakeshore;
  if (slope > 0.19 || elevation > seaLevel + 13) return BiomeId.Rock;
  const forest = forestNoise(x * 8.5 + 31, y * 8.5, z * 8.5);
  return forest > -0.08 ? BiomeId.AutumnForest : BiomeId.GoldenMeadow;
}

function smoothTerrainNormals(geometry: THREE.BufferGeometry) {
  const positions = geometry.getAttribute('position');
  const normals = geometry.getAttribute('normal');
  const sums = new Map<string, [number, number, number]>();
  const vertexKey = (index: number) => `${Math.round(positions.getX(index) * 1000)},${Math.round(positions.getY(index) * 1000)},${Math.round(positions.getZ(index) * 1000)}`;

  for (let index = 0; index < positions.count; index += 1) {
    const key = vertexKey(index);
    const sum = sums.get(key);
    if (sum) {
      sum[0] += normals.getX(index);
      sum[1] += normals.getY(index);
      sum[2] += normals.getZ(index);
    } else {
      sums.set(key, [normals.getX(index), normals.getY(index), normals.getZ(index)]);
    }
  }

  const smoothed = new THREE.Vector3();
  for (let index = 0; index < positions.count; index += 1) {
    smoothed.fromArray(sums.get(vertexKey(index))!).normalize();
    normals.setXYZ(index, smoothed.x, smoothed.y, smoothed.z);
  }
  normals.needsUpdate = true;
}

export function createEmberTerrainChunks(): THREE.BufferGeometry[] {
  const geometry = new THREE.IcosahedronGeometry(radius, 56);
  const positions = geometry.getAttribute('position');
  const direction = new THREE.Vector3();
  const position = new THREE.Vector3();
  for (let i = 0; i < positions.count; i++) {
    direction.fromBufferAttribute(positions, i).normalize();
    const elevation = sampleEmberElevation(direction.x, direction.y, direction.z);
    positions.setXYZ(i, direction.x * (radius + elevation), direction.y * (radius + elevation), direction.z * (radius + elevation));
  }
  positions.needsUpdate = true;
  geometry.computeVertexNormals();

  const biomeIds = new Uint8Array(positions.count);
  const colors = new Float32Array(positions.count * 3);
  const normal = new THREE.Vector3();
  const normals = geometry.getAttribute('normal');
  for (let i = 0; i < positions.count; i += 3) {
    direction.set(0, 0, 0);
    for (let corner = 0; corner < 3; corner++) {
      position.fromBufferAttribute(positions, i + corner);
      direction.add(position);
    }
    direction.normalize();
    normal.fromBufferAttribute(normals, i);
    const elevation = sampleEmberElevation(direction.x, direction.y, direction.z);
    const slope = 1 - Math.max(0, normal.dot(direction));
    const biome = classifyEmberBiome(elevation, slope, direction.x, direction.y, direction.z);
    const base = biome === BiomeId.AutumnForest ? emberTerrainPalette.forest
      : biome === BiomeId.GoldenMeadow ? emberTerrainPalette.meadow
      : biome === BiomeId.Rock ? emberTerrainPalette.rock
      : biome === BiomeId.Lakeshore ? emberTerrainPalette.shore : emberTerrainPalette.underwater;
    for (let corner = 0; corner < 3; corner++) {
      const vertex = i + corner;
      biomeIds[vertex] = biome;
      colors[vertex * 3] = base.r;
      colors[vertex * 3 + 1] = base.g;
      colors[vertex * 3 + 2] = base.b;
    }
  }
  smoothTerrainNormals(geometry);
  const biomeWeights = new Float32Array(positions.count * 4);
  const underwaterWeights = new Float32Array(positions.count);
  for (let index = 0; index < positions.count; index += 1) {
    direction.fromBufferAttribute(positions, index).normalize();
    normal.fromBufferAttribute(normals, index);
    const elevation = position.fromBufferAttribute(positions, index).length() - radius;
    const slope = 1 - Math.max(0, normal.dot(direction));
    const biome = classifyEmberBiome(elevation, slope, direction.x, direction.y, direction.z);
    if (biome === BiomeId.AutumnForest) biomeWeights[index * 4] = 1;
    else if (biome === BiomeId.GoldenMeadow) biomeWeights[index * 4 + 1] = 1;
    else if (biome === BiomeId.Rock) biomeWeights[index * 4 + 2] = 1;
    else if (biome === BiomeId.Lakeshore) biomeWeights[index * 4 + 3] = 1;
    else underwaterWeights[index] = 1;
  }
  geometry.setAttribute('biomeId', new THREE.BufferAttribute(biomeIds, 1));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('emberBiomeWeights', new THREE.BufferAttribute(biomeWeights, 4));
  geometry.setAttribute('emberUnderwaterWeight', new THREE.BufferAttribute(underwaterWeights, 1));
  const chunks = splitGeometryIntoSphericalSubchunks(geometry, 2);
  geometry.dispose();
  return chunks;
}

let cachedChunks: THREE.BufferGeometry[] | null = null;
let cachedBounceMap: PlanetBounceMapData | null = null;

export function getEmberTerrainChunks(): THREE.BufferGeometry[] {
  cachedChunks ??= createEmberTerrainChunks();
  return cachedChunks;
}

export function getEmberBounceMap(): PlanetBounceMapData {
  cachedBounceMap ??= bakePlanetBounceMap(getEmberTerrainChunks());
  return cachedBounceMap;
}
