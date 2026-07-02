import * as THREE from 'three';
import { biomeCatalog } from './biomeCatalog';
import { BIOME_ATTRIBUTE, type BiomeDefinition, type BiomeId } from './types';

function getAttribute(geometry: THREE.BufferGeometry): THREE.BufferAttribute {
  const attribute = geometry.getAttribute(BIOME_ATTRIBUTE);
  if (!attribute) {
    throw new Error(`[Biome] Geometry has no "${BIOME_ATTRIBUTE}" attribute`);
  }
  return attribute as THREE.BufferAttribute;
}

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

export function getBiomeAtVertex(
  geometry: THREE.BufferGeometry,
  vertexIndex: number,
): BiomeDefinition {
  return biomeCatalog.get(getBiomeIdAtVertex(geometry, vertexIndex));
}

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

export function getBiomeAtIntersection(
  intersection: Pick<THREE.Intersection, 'object' | 'faceIndex'>,
): BiomeDefinition | undefined {
  if (intersection.faceIndex == null) return undefined;
  const object = intersection.object as THREE.Mesh;
  if (!object.geometry) return undefined;
  return getBiomeAtFace(object.geometry, intersection.faceIndex);
}
