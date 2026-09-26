import * as THREE from 'three';
import {
  BIOME_WEIGHTS_ATTRIBUTE,
  BiomeId,
  biomeCatalog,
} from '@/features/biome';

export interface PlanetBounceMapData {
  readonly size: number;
  readonly faces: Uint8Array[];
  readonly minRadius: number;
  readonly radiusRange: number;
}

const FACE_COUNT = 6;
const CHANNEL_COUNT = 4;

export function bakePlanetBounceMap(
  geometry: THREE.BufferGeometry | readonly THREE.BufferGeometry[],
  size = 64,
): PlanetBounceMapData {
  const geometries = Array.isArray(geometry) ? geometry : [geometry];
  for (const chunk of geometries) {
    if (!chunk.getAttribute('position') || (!chunk.getAttribute(BIOME_WEIGHTS_ATTRIBUTE) && !chunk.getAttribute('color'))) {
      throw new Error('[PlanetBounceMap] position and surface color are required');
    }
  }

  const snowColor = biomeCatalog.get(BiomeId.Snow).color;
  const rockColor = biomeCatalog.get(BiomeId.Rock).color;
  const iceColor = biomeCatalog.get(BiomeId.Ice).color;
  const underwaterColor = biomeCatalog.get(BiomeId.Underwater).color;

  let minRadius = Number.POSITIVE_INFINITY;
  let maxRadius = 0;
  for (const chunk of geometries) {
    const position = chunk.getAttribute('position');
    for (let index = 0; index < position.count; index += 1) {
      const radius = Math.hypot(position.getX(index), position.getY(index), position.getZ(index));
      minRadius = Math.min(minRadius, radius);
      maxRadius = Math.max(maxRadius, radius);
    }
  }

  const radiusRange = Math.max(maxRadius - minRadius, 1e-6);
  const pixelCount = size * size;
  const sums = Array.from(
    { length: FACE_COUNT },
    () => new Float64Array(pixelCount * CHANNEL_COUNT),
  );
  const counts = Array.from(
    { length: FACE_COUNT },
    () => new Uint32Array(pixelCount),
  );
  const texel = new Int32Array(3);

  let averageR = 0;
  let averageG = 0;
  let averageB = 0;
  let averageRadius = 0;
  let sampleCount = 0;

  for (const chunk of geometries) {
    const position = chunk.getAttribute('position');
    const biomeWeights = chunk.getAttribute(BIOME_WEIGHTS_ATTRIBUTE);
    const vertexColor = chunk.getAttribute('color');
    for (let index = 0; index < position.count; index += 1) {
      const x = position.getX(index);
      const y = position.getY(index);
      const z = position.getZ(index);
      const radius = Math.hypot(x, y, z);
      const snow = biomeWeights?.getX(index) ?? 0;
      const rock = biomeWeights?.getY(index) ?? 0;
      const ice = biomeWeights?.getZ(index) ?? 0;
      const underwater = biomeWeights?.getW(index) ?? 0;
      const r = biomeWeights
        ? snow * snowColor.r + rock * rockColor.r + ice * iceColor.r + underwater * underwaterColor.r
        : vertexColor!.getX(index);
      const g = biomeWeights
        ? snow * snowColor.g + rock * rockColor.g + ice * iceColor.g + underwater * underwaterColor.g
        : vertexColor!.getY(index);
      const b = biomeWeights
        ? snow * snowColor.b + rock * rockColor.b + ice * iceColor.b + underwater * underwaterColor.b
        : vertexColor!.getZ(index);

      resolveCubeTexel(x, y, z, size, texel);
      const face = texel[0];
      const pixel = texel[2] * size + texel[1];
      const offset = pixel * CHANNEL_COUNT;
      const faceSums = sums[face];

      faceSums[offset] += r;
      faceSums[offset + 1] += g;
      faceSums[offset + 2] += b;
      faceSums[offset + 3] += (radius - minRadius) / radiusRange;
      counts[face][pixel] += 1;

      averageR += r;
      averageG += g;
      averageB += b;
      averageRadius += (radius - minRadius) / radiusRange;
      sampleCount += 1;
    }
  }

  sampleCount = Math.max(sampleCount, 1);
  const fallback = [
    averageR / sampleCount,
    averageG / sampleCount,
    averageB / sampleCount,
    averageRadius / sampleCount,
  ];
  const faces = sums.map((faceSums, face) => {
    const data = new Uint8Array(pixelCount * CHANNEL_COUNT);
    for (let pixel = 0; pixel < pixelCount; pixel += 1) {
      const count = counts[face][pixel];
      const offset = pixel * CHANNEL_COUNT;
      for (let channel = 0; channel < CHANNEL_COUNT; channel += 1) {
        const value = count > 0
          ? faceSums[offset + channel] / count
          : fallback[channel];
        data[offset + channel] = Math.round(THREE.MathUtils.clamp(value, 0, 1) * 255);
      }
    }
    return data;
  });

  return { size, faces, minRadius, radiusRange };
}

function resolveCubeTexel(
  x: number,
  y: number,
  z: number,
  size: number,
  output: Int32Array,
): void {
  const ax = Math.abs(x);
  const ay = Math.abs(y);
  const az = Math.abs(z);
  let face: number;
  let sc: number;
  let tc: number;
  let major: number;

  if (ax >= ay && ax >= az) {
    face = x >= 0 ? 0 : 1;
    sc = x >= 0 ? -z : z;
    tc = -y;
    major = ax;
  } else if (ay >= az) {
    face = y >= 0 ? 2 : 3;
    sc = x;
    tc = y >= 0 ? z : -z;
    major = ay;
  } else {
    face = z >= 0 ? 4 : 5;
    sc = z >= 0 ? x : -x;
    tc = -y;
    major = az;
  }

  const u = (sc / major + 1) * 0.5;
  const v = (tc / major + 1) * 0.5;
  output[0] = face;
  output[1] = Math.min(size - 1, Math.max(0, Math.floor(u * size)));
  output[2] = Math.min(size - 1, Math.max(0, Math.floor(v * size)));
}
