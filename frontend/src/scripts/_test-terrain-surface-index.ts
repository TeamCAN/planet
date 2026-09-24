import * as THREE from 'three';
import Geometry from '@/features/planet/Geometry';
import { getBiomeAtIntersection } from '@/features/biome';
import { planetSettings } from '@/features/planet/constants';
import {
  buildIndexedPlanetColliderGeometry,
  buildPlanetColliderTiles,
  samplePlanetColliderSurface,
} from '@/features/planet/planetColliderGeometry';
import { TerrainSurfaceIndex } from '@/features/planet/terrainSurfaceIndex';

const SAMPLE_COUNT = 1500;
const POSITION_EPSILON = 1e-5;
const NORMAL_DOT_EPSILON = 0.99999;

const geometry = new Geometry();
const terrain = geometry.snowyPlanetGeometry;
const meshes = terrain.map((chunk) => new THREE.Mesh(chunk));
const raycaster = new THREE.Raycaster();
const rayStartRadius = planetSettings.radius + planetSettings.mountainHeight + 100;
raycaster.far = rayStartRadius;

const indexStartedAt = performance.now();
const surfaceIndex = new TerrainSurfaceIndex(terrain);
const indexElapsed = performance.now() - indexStartedAt;
const origin = new THREE.Vector3();
const direction = new THREE.Vector3();
const inward = new THREE.Vector3();
const sampledPosition = new THREE.Vector3();
const sampledNormal = new THREE.Vector3();
const goldenAngle = Math.PI * (3 - Math.sqrt(5));
let misses = 0;
let biomeMismatches = 0;
let maxPositionError = 0;
let minNormalDot = 1;

const sampleStartedAt = performance.now();
for (let index = 0; index < SAMPLE_COUNT; index++) {
  const y = 1 - (2 * (index + 0.5)) / SAMPLE_COUNT;
  const radial = Math.sqrt(Math.max(0, 1 - y * y));
  const angle = goldenAngle * index;
  direction.set(Math.cos(angle) * radial, y, Math.sin(angle) * radial);
  origin.copy(direction).multiplyScalar(rayStartRadius);
  inward.copy(direction).negate();
  raycaster.set(origin, inward);

  const expected = raycaster.intersectObjects(meshes, false)[0];
  const actual = surfaceIndex.sample(direction.x, direction.y, direction.z, rayStartRadius);
  if (!expected || !actual) {
    misses++;
    continue;
  }

  sampledPosition.fromArray(actual.position);
  maxPositionError = Math.max(maxPositionError, sampledPosition.distanceTo(expected.point));
  if (expected.face) {
    sampledNormal.fromArray(actual.normal);
    minNormalDot = Math.min(minNormalDot, sampledNormal.dot(expected.face.normal));
  }
  if (getBiomeAtIntersection(expected)?.id !== actual.biomeId) biomeMismatches++;
}
const sampleElapsed = performance.now() - sampleStartedAt;

for (const [x, y, z] of [
  [0.2034154398448136, 0.45774655523853064, 0.8655],
  [-0.015300306887281859, 0.047163414943735334, 0.99877],
]) {
  direction.set(x, y, z).normalize();
  origin.copy(direction).multiplyScalar(rayStartRadius);
  inward.copy(direction).negate();
  raycaster.set(origin, inward);
  const expected = raycaster.intersectObjects(meshes, false)[0];
  const actual = surfaceIndex.sample(direction.x, direction.y, direction.z, rayStartRadius);
  if (!expected || !actual) {
    misses++;
  } else {
    maxPositionError = Math.max(maxPositionError,
      sampledPosition.fromArray(actual.position).distanceTo(expected.point));
  }
}

let colliderPositionMismatches = 0;
let renderVertexCount = 0;
let colliderVertexCount = 0;
let tileTriangleCount = 0;
let tileVertexMismatches = 0;
let nextTileId = 0;
const colliderTiles: ReturnType<typeof buildPlanetColliderTiles> = [];
for (const chunk of terrain) {
  const collider = buildIndexedPlanetColliderGeometry(chunk);
  const position = chunk.getAttribute('position');
  renderVertexCount += position.count;
  colliderVertexCount += collider.vertices.length / 3;
  for (let index = 0; index < collider.indices.length; index++) {
    const sourceOffset = index * 3;
    const colliderOffset = collider.indices[index] * 3;
    if (
      position.array[sourceOffset] !== collider.vertices[colliderOffset]
      || position.array[sourceOffset + 1] !== collider.vertices[colliderOffset + 1]
      || position.array[sourceOffset + 2] !== collider.vertices[colliderOffset + 2]
    ) {
      colliderPositionMismatches++;
    }
  }

  const sourceVertices = new Set<string>();
  for (let index = 0; index < position.count; index++) {
    sourceVertices.add(`${position.getX(index)}:${position.getY(index)}:${position.getZ(index)}`);
  }
  const tiles = buildPlanetColliderTiles(chunk, nextTileId);
  nextTileId += tiles.length;
  colliderTiles.push(...tiles);
  for (const tile of tiles) {
    tileTriangleCount += tile.indices.length / 3;
    for (let index = 0; index < tile.vertices.length; index += 3) {
      const key = `${tile.vertices[index]}:${tile.vertices[index + 1]}:${tile.vertices[index + 2]}`;
      if (!sourceVertices.has(key)) tileVertexMismatches++;
    }
  }
}

const renderTriangleCount = renderVertexCount / 3;
let tileSurfaceMisses = 0;
let maxTileSurfaceError = 0;
for (let index = 0; index < SAMPLE_COUNT; index++) {
  const y = 1 - (2 * (index + 0.5)) / SAMPLE_COUNT;
  const radial = Math.sqrt(Math.max(0, 1 - y * y));
  const angle = goldenAngle * index;
  direction.set(Math.cos(angle) * radial, y, Math.sin(angle) * radial);
  const expected = surfaceIndex.sample(direction.x, direction.y, direction.z, rayStartRadius);
  const actual = samplePlanetColliderSurface(
    colliderTiles,
    direction.toArray(),
    rayStartRadius,
  );
  if (!expected || !actual) {
    tileSurfaceMisses += 1;
    continue;
  }
  sampledPosition.fromArray(actual);
  maxTileSurfaceError = Math.max(
    maxTileSurfaceError,
    sampledPosition.distanceTo(new THREE.Vector3(...expected.position)),
  );
}

console.log({
  chunks: terrain.length,
  indexElapsedMs: Number(indexElapsed.toFixed(1)),
  comparisonElapsedMs: Number(sampleElapsed.toFixed(1)),
  misses,
  biomeMismatches,
  maxPositionError,
  minNormalDot,
  renderVertexCount,
  colliderVertexCount,
  colliderPositionMismatches,
  colliderTileCount: colliderTiles.length,
  maxTileTriangles: Math.max(...colliderTiles.map((tile) => tile.indices.length / 3)),
  maxTileAngularRadiusDegrees: Math.max(...colliderTiles.map((tile) => tile.angularRadius)) * 180 / Math.PI,
  tileTriangleCount,
  tileVertexMismatches,
  tileSurfaceMisses,
  maxTileSurfaceError,
});

if (
  misses > 0
  || biomeMismatches > 0
  || maxPositionError > POSITION_EPSILON
  || minNormalDot < NORMAL_DOT_EPSILON
  || colliderPositionMismatches > 0
  || tileTriangleCount !== renderTriangleCount
  || tileVertexMismatches > 0
  || tileSurfaceMisses > 0
  || maxTileSurfaceError > POSITION_EPSILON
) {
  process.exitCode = 1;
}
