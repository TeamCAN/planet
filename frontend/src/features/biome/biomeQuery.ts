import * as THREE from 'three';
import { biomeCatalog } from './biomeCatalog';
import { getDominantBiomeId } from './biomeWeights';
import {
  BIOME_ATTRIBUTE,
  BIOME_WEIGHTS_ATTRIBUTE,
  BiomeId,
  type BiomeDefinition,
} from './types';

const triangleA = new THREE.Vector3();
const triangleB = new THREE.Vector3();
const triangleC = new THREE.Vector3();
const localPoint = new THREE.Vector3();
const barycentric = new THREE.Vector3();

// Retrieves the per-vertex biome id attribute from geometry, throwing if it wasn't baked in.
function getAttribute(geometry: THREE.BufferGeometry): THREE.BufferAttribute {
  const attribute = geometry.getAttribute(BIOME_ATTRIBUTE);
  if (!attribute) {
    throw new Error(`[Biome] Geometry has no "${BIOME_ATTRIBUTE}" attribute`);
  }
  return attribute as THREE.BufferAttribute;
}

// Looks up the raw biome id stored on a specific vertex of the geometry.
export function getBiomeIdAtVertex(
  geometry: THREE.BufferGeometry,
  vertexIndex: number,
): BiomeId {
  const attribute = getAttribute(geometry);
  if (vertexIndex < 0 || vertexIndex >= attribute.count) {
    throw new RangeError(`[Biome] Vertex index ${vertexIndex} is out of range`);
  }
  return attribute.getX(vertexIndex) as BiomeId;
}

// Resolves the full biome definition for a given vertex.
export function getBiomeAtVertex(
  geometry: THREE.BufferGeometry,
  vertexIndex: number,
): BiomeDefinition {
  return biomeCatalog.get(getBiomeIdAtVertex(geometry, vertexIndex));
}

// Resolves the biome definition for a triangle face, using its first vertex (indexed or not) as the sample point.
export function getBiomeAtFace(
  geometry: THREE.BufferGeometry,
  faceIndex: number,
): BiomeDefinition {
  if (faceIndex < 0) throw new RangeError('[Biome] Face index must be non-negative');
  const vertexIndex = geometry.index
    ? geometry.index.getX(faceIndex * 3)
    : faceIndex * 3;
  return getBiomeAtVertex(geometry, vertexIndex);
}

// Convenience helper to get the biome at a raycast intersection, e.g. for detecting what terrain the player is standing on.
export function getBiomeAtIntersection(
  intersection: Pick<THREE.Intersection, 'object' | 'faceIndex' | 'point'>,
): BiomeDefinition | undefined {
  if (intersection.faceIndex == null) return undefined;
  const object = intersection.object as THREE.Mesh;
  if (!object.geometry) return undefined;

  const geometry = object.geometry;
  const weights = geometry.getAttribute(BIOME_WEIGHTS_ATTRIBUTE);
  const biomeIds = geometry.getAttribute(BIOME_ATTRIBUTE);
  const position = geometry.getAttribute('position');
  if (!position) return getBiomeAtFace(geometry, intersection.faceIndex);

  const baseIndex = intersection.faceIndex * 3;
  const index = geometry.getIndex();
  const a = index ? index.getX(baseIndex) : baseIndex;
  const b = index ? index.getX(baseIndex + 1) : baseIndex + 1;
  const c = index ? index.getX(baseIndex + 2) : baseIndex + 2;

  triangleA.fromBufferAttribute(position, a);
  triangleB.fromBufferAttribute(position, b);
  triangleC.fromBufferAttribute(position, c);
  localPoint.copy(intersection.point);
  object.worldToLocal(localPoint);
  if (!THREE.Triangle.getBarycoord(
    localPoint,
    triangleA,
    triangleB,
    triangleC,
    barycentric,
  )) {
    return getBiomeAtFace(geometry, intersection.faceIndex);
  }

  if (biomeIds) {
    if (!weights) {
      const contributions = new Map<BiomeId, number>();
      for (const [vertex, weight] of [[a, barycentric.x], [b, barycentric.y], [c, barycentric.z]] as const) {
        const id = biomeIds.getX(vertex) as BiomeId;
        contributions.set(id, (contributions.get(id) ?? 0) + weight);
      }
      return biomeCatalog.get([...contributions].sort((left, right) => right[1] - left[1])[0][0]);
    }
    const islandWeight = Number(biomeIds.getX(a) === BiomeId.Island) * barycentric.x
      + Number(biomeIds.getX(b) === BiomeId.Island) * barycentric.y
      + Number(biomeIds.getX(c) === BiomeId.Island) * barycentric.z;
    if (islandWeight >= 0.5) return biomeCatalog.get(BiomeId.Island);
  }

  if (!weights) return getBiomeAtFace(geometry, intersection.faceIndex);

  const snow = interpolateWeight(weights, a, b, c, barycentric, 0);
  const rock = interpolateWeight(weights, a, b, c, barycentric, 1);
  const ice = interpolateWeight(weights, a, b, c, barycentric, 2);
  const underwater = interpolateWeight(weights, a, b, c, barycentric, 3);
  return biomeCatalog.get(getDominantBiomeId(snow, rock, ice, underwater));
}

function interpolateWeight(
  attribute: THREE.BufferAttribute | THREE.InterleavedBufferAttribute,
  a: number,
  b: number,
  c: number,
  bary: THREE.Vector3,
  channel: number,
): number {
  const read = channel === 0
    ? (index: number) => attribute.getX(index)
    : channel === 1
      ? (index: number) => attribute.getY(index)
      : channel === 2
        ? (index: number) => attribute.getZ(index)
        : (index: number) => attribute.getW(index);
  return read(a) * bary.x + read(b) * bary.y + read(c) * bary.z;
}
