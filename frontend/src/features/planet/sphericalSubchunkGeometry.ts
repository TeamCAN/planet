import * as THREE from 'three';
import { findChunkForSphereUp } from './snow/geometry/IndexedIcosahedron';

type SupportedArray =
  | Float32Array
  | Uint8Array
  | Uint16Array
  | Uint32Array
  | Int8Array
  | Int16Array
  | Int32Array;

interface AttributeMeta {
  itemSize: number;
  normalized: boolean;
  sourceArray: SupportedArray;
}

interface SubchunkGroup {
  attributes: Record<string, number[]>;
}

const _baryScratch = new Float32Array(3);

export function splitGeometryIntoSphericalSubchunks(
  geometry: THREE.BufferGeometry,
  subdivisions: number,
  onProgress?: (progress: number) => void,
): THREE.BufferGeometry[] {
  if (subdivisions < 1) {
    throw new Error(`[SphericalSubchunk] subdivisions must be >= 1, got ${subdivisions}`);
  }

  const source = geometry.index ? geometry.toNonIndexed() : geometry;
  const position = source.attributes.position as THREE.BufferAttribute | undefined;
  if (!position) return [];

  const attributeNames = Object.keys(source.attributes);
  const metas: Record<string, AttributeMeta> = {};
  for (const name of attributeNames) {
    const attr = source.attributes[name];
    if (!(attr instanceof THREE.BufferAttribute)) continue;
    metas[name] = {
      itemSize: attr.itemSize,
      normalized: attr.normalized,
      sourceArray: attr.array as SupportedArray,
    };
  }

  const groups = new Map<number, SubchunkGroup>();
  const triangleCount = Math.floor(position.count / 3);

  for (let tri = 0; tri < triangleCount; tri++) {
    const i0 = tri * 3;
    const x = position.getX(i0) + position.getX(i0 + 1) + position.getX(i0 + 2);
    const y = position.getY(i0) + position.getY(i0 + 1) + position.getY(i0 + 2);
    const z = position.getZ(i0) + position.getZ(i0 + 1) + position.getZ(i0 + 2);
    const lengthSq = x * x + y * y + z * z;
    if (lengthSq < 9e-10) continue;
    const inverseLength = 1 / Math.sqrt(lengthSq);

    const baseChunkId = findChunkForSphereUp(x * inverseLength, y * inverseLength, z * inverseLength, _baryScratch);
    if (baseChunkId < 0) continue;

    const localSubchunkId = getSubchunkId(_baryScratch[1], _baryScratch[2], subdivisions);
    const key = baseChunkId * subdivisions * subdivisions + localSubchunkId;
    let group = groups.get(key);
    if (!group) {
      group = { attributes: {} };
      for (const name of attributeNames) group.attributes[name] = [];
      groups.set(key, group);
    }

    for (let corner = 0; corner < 3; corner++) {
      const vertexIndex = i0 + corner;
      for (const name of attributeNames) {
        const attr = source.attributes[name] as THREE.BufferAttribute;
        const out = group.attributes[name];
        for (let k = 0; k < attr.itemSize; k++) {
          out.push(attr.array[vertexIndex * attr.itemSize + k]);
        }
      }
    }
    if ((tri & 4095) === 0) onProgress?.(tri / triangleCount);
  }

  onProgress?.(1);

  if (source !== geometry) source.dispose();

  return [...groups.entries()]
    .sort(([a], [b]) => a - b)
    .map(([, group]) => {
      const chunkGeo = new THREE.BufferGeometry();
      for (const name of attributeNames) {
        const meta = metas[name];
        if (!meta) continue;
        const array = createTypedArray(meta.sourceArray, group.attributes[name]);
        chunkGeo.setAttribute(name, new THREE.BufferAttribute(array, meta.itemSize, meta.normalized));
      }
      chunkGeo.computeBoundingSphere();
      return chunkGeo;
    });
}

function getSubchunkId(baryJ: number, baryK: number, subdivisions: number): number {
  let j = Math.min(subdivisions - 1, Math.max(0, Math.floor(baryJ * subdivisions)));
  let k = Math.min(subdivisions - 1, Math.max(0, Math.floor(baryK * subdivisions)));

  while (j + k >= subdivisions) {
    const jFrac = baryJ * subdivisions - j;
    const kFrac = baryK * subdivisions - k;
    if (jFrac < kFrac) j--;
    else k--;
  }

  return k * subdivisions + j;
}

function createTypedArray(template: SupportedArray, data: number[]): SupportedArray {
  if (template instanceof Uint8Array) return Uint8Array.from(data);
  if (template instanceof Uint16Array) return Uint16Array.from(data);
  if (template instanceof Uint32Array) return Uint32Array.from(data);
  if (template instanceof Int8Array) return Int8Array.from(data);
  if (template instanceof Int16Array) return Int16Array.from(data);
  if (template instanceof Int32Array) return Int32Array.from(data);
  return Float32Array.from(data);
}
