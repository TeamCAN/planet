import * as THREE from 'three';
import { biomeCatalog } from './biomeCatalog';
import { BIOME_ATTRIBUTE, type BiomeDefinition, type BiomeId } from './types';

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
  intersection: Pick<THREE.Intersection, 'object' | 'faceIndex'>,
): BiomeDefinition | undefined {
  if (intersection.faceIndex == null) return undefined;
  const object = intersection.object as THREE.Mesh;
  if (!object.geometry) return undefined;
  return getBiomeAtFace(object.geometry, intersection.faceIndex);
}
