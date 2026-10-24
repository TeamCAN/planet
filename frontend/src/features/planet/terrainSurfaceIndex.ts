import * as THREE from 'three';
import {
  BIOME_ATTRIBUTE,
  BIOME_WEIGHTS_ATTRIBUTE,
  BiomeId,
  getDominantBiomeId,
} from '@/features/biome';
import { findChunkForSphereUp } from './snow/geometry/IndexedIcosahedron';

const TRIANGLE_REF_STRIDE = 1_048_576;
const DEFAULT_BIN_RESOLUTION = 128;
const BIN_SEARCH_RADIUS = 2;
const INTERSECTION_EPSILON = 1e-6;

interface TerrainChunkData {
  position: THREE.BufferAttribute;
  biomeIds?: THREE.BufferAttribute;
  biomeWeights?: THREE.BufferAttribute;
}

export interface TerrainSurfaceSample {
  position: [number, number, number];
  normal: [number, number, number];
  triangleRef: number;
  biomeId: BiomeId;
  biomeWeights: [number, number, number, number];
}

interface TriangleHit {
  ref: number;
  distance: number;
  barycentric: [number, number, number];
}

// 실제 렌더 지형 삼각형을 구면 격자로 색인해 방사형 표면 조회를 상수 시간에 가깝게 처리
export class TerrainSurfaceIndex {
  private readonly chunks: TerrainChunkData[];
  private readonly bins = new Map<number, number[]>();
  private readonly faceTriangles = Array.from({ length: 20 }, () => [] as number[]);
  private readonly resolution: number;
  private readonly queryBarycentric = new Float32Array(3);
  private readonly queryCandidates = new Set<number>();

  constructor(
    geometries: readonly THREE.BufferGeometry[],
    resolution = DEFAULT_BIN_RESOLUTION,
  ) {
    this.resolution = Math.max(8, Math.floor(resolution));
    this.chunks = geometries.map((geometry) => ({
      position: geometry.getAttribute('position') as THREE.BufferAttribute,
      biomeIds: geometry.getAttribute(BIOME_ATTRIBUTE) as THREE.BufferAttribute | undefined,
      biomeWeights: geometry.getAttribute(BIOME_WEIGHTS_ATTRIBUTE) as THREE.BufferAttribute | undefined,
    }));
    this.buildIndex();
  }

  getTriangle(ref: number): [[number, number, number], [number, number, number], [number, number, number]] | null {
    return this.getTriangleInto(ref, [[0, 0, 0], [0, 0, 0], [0, 0, 0]]);
  }

  getTriangleInto(ref: number, output: [[number, number, number], [number, number, number], [number, number, number]]) {
    const chunkIndex = Math.floor(ref / TRIANGLE_REF_STRIDE);
    const faceIndex = ref - chunkIndex * TRIANGLE_REF_STRIDE;
    const position = this.chunks[chunkIndex]?.position;
    if (!position || faceIndex < 0 || faceIndex * 3 + 2 >= position.count) return null;
    for (let corner = 0; corner < 3; corner++) {
      const index = faceIndex * 3 + corner;
      output[corner][0] = position.getX(index); output[corner][1] = position.getY(index); output[corner][2] = position.getZ(index);
    }
    return output;
  }

  sample(
    sx: number,
    sy: number,
    sz: number,
    rayStartRadius: number,
  ): TerrainSurfaceSample | null {
    return this.sampleInto(sx, sy, sz, rayStartRadius, {
      position: [0, 0, 0], normal: [0, 0, 0], triangleRef: -1,
      biomeId: BiomeId.Snow, biomeWeights: [1, 0, 0, 0],
    });
  }

  sampleInto(sx: number, sy: number, sz: number, rayStartRadius: number, output: TerrainSurfaceSample): TerrainSurfaceSample | null {
    const invLength = 1 / Math.hypot(sx, sy, sz);
    if (!Number.isFinite(invLength)) return null;
    const dx = sx * invLength;
    const dy = sy * invLength;
    const dz = sz * invLength;
    const faceId = findChunkForSphereUp(dx, dy, dz, this.queryBarycentric);
    if (faceId < 0) return null;

    const binJ = Math.min(
      this.resolution - 1,
      Math.max(0, Math.floor(this.queryBarycentric[1] * this.resolution)),
    );
    const binK = Math.min(
      this.resolution - 1,
      Math.max(0, Math.floor(this.queryBarycentric[2] * this.resolution)),
    );
    const candidates = this.queryCandidates;
    candidates.clear();
    for (let offsetJ = -BIN_SEARCH_RADIUS; offsetJ <= BIN_SEARCH_RADIUS; offsetJ++) {
      const j = binJ + offsetJ;
      if (j < 0 || j >= this.resolution) continue;
      for (let offsetK = -BIN_SEARCH_RADIUS; offsetK <= BIN_SEARCH_RADIUS; offsetK++) {
        const k = binK + offsetK;
        if (k < 0 || k >= this.resolution) continue;
        const refs = this.bins.get(this.getBinKey(faceId, j, k));
        if (!refs) continue;
        for (const ref of refs) candidates.add(ref);
      }
    }

    let hit = this.findNearestHit(candidates, dx, dy, dz, rayStartRadius);
    if (!hit) {
      // 청크 경계와 강한 정점 jitter에서만 사용하는 정확성 우선 fallback
      hit = this.findNearestHit(this.faceTriangles[faceId], dx, dy, dz, rayStartRadius);
    }
    return hit ? this.createSample(hit, dx, dy, dz, rayStartRadius, output) : null;
  }

  private buildIndex(): void {
    const barycentric = new Float32Array(3);
    const indexedFaces: number[] = [];
    const indexedBins: number[] = [];
    let ref = 0;
    const indexPoint = (x: number, y: number, z: number) => {
      const inverseLength = 1 / Math.hypot(x, y, z);
      const faceId = findChunkForSphereUp(
        x * inverseLength, y * inverseLength, z * inverseLength, barycentric,
      );
      if (faceId < 0) return;
      if (!indexedFaces.includes(faceId)) {
        this.faceTriangles[faceId].push(ref);
        indexedFaces.push(faceId);
      }
      const j = Math.min(this.resolution - 1, Math.max(0, Math.floor(barycentric[1] * this.resolution)));
      const k = Math.min(this.resolution - 1, Math.max(0, Math.floor(barycentric[2] * this.resolution)));
      const key = this.getBinKey(faceId, j, k);
      if (indexedBins.includes(key)) return;
      const bin = this.bins.get(key);
      if (bin) bin.push(ref);
      else this.bins.set(key, [ref]);
      indexedBins.push(key);
    };
    for (let chunkIndex = 0; chunkIndex < this.chunks.length; chunkIndex++) {
      const position = this.chunks[chunkIndex].position;
      const triangleCount = Math.floor(position.count / 3);
      for (let faceIndex = 0; faceIndex < triangleCount; faceIndex++) {
        const base = faceIndex * 3;
        ref = chunkIndex * TRIANGLE_REF_STRIDE + faceIndex;
        indexedFaces.length = 0;
        indexedBins.length = 0;
        const ax = position.getX(base);
        const ay = position.getY(base);
        const az = position.getZ(base);
        const bx = position.getX(base + 1);
        const by = position.getY(base + 1);
        const bz = position.getZ(base + 1);
        const cx = position.getX(base + 2);
        const cy = position.getY(base + 2);
        const cz = position.getZ(base + 2);
        indexPoint(ax + bx + cx, ay + by + cy, az + bz + cz);
        indexPoint(ax, ay, az);
        indexPoint(bx, by, bz);
        indexPoint(cx, cy, cz);
      }
    }
  }

  private getBinKey(faceId: number, j: number, k: number): number {
    return (faceId * this.resolution + j) * this.resolution + k;
  }

  private findNearestHit(
    refs: Iterable<number>,
    dx: number,
    dy: number,
    dz: number,
    rayStartRadius: number,
  ): TriangleHit | null {
    let nearest: TriangleHit | null = null;
    for (const ref of refs) {
      const chunkIndex = Math.floor(ref / TRIANGLE_REF_STRIDE);
      const faceIndex = ref - chunkIndex * TRIANGLE_REF_STRIDE;
      const position = this.chunks[chunkIndex]?.position;
      if (!position) continue;
      const base = faceIndex * 3;

      const ax = position.getX(base);
      const ay = position.getY(base);
      const az = position.getZ(base);
      const bx = position.getX(base + 1);
      const by = position.getY(base + 1);
      const bz = position.getZ(base + 1);
      const cx = position.getX(base + 2);
      const cy = position.getY(base + 2);
      const cz = position.getZ(base + 2);
      const edge1x = bx - ax;
      const edge1y = by - ay;
      const edge1z = bz - az;
      const edge2x = cx - ax;
      const edge2y = cy - ay;
      const edge2z = cz - az;
      const rayX = -dx;
      const rayY = -dy;
      const rayZ = -dz;
      const px = rayY * edge2z - rayZ * edge2y;
      const py = rayZ * edge2x - rayX * edge2z;
      const pz = rayX * edge2y - rayY * edge2x;
      const determinant = edge1x * px + edge1y * py + edge1z * pz;
      if (Math.abs(determinant) < INTERSECTION_EPSILON) continue;

      const invDeterminant = 1 / determinant;
      const tx = dx * rayStartRadius - ax;
      const ty = dy * rayStartRadius - ay;
      const tz = dz * rayStartRadius - az;
      const u = (tx * px + ty * py + tz * pz) * invDeterminant;
      if (u < -INTERSECTION_EPSILON || u > 1 + INTERSECTION_EPSILON) continue;

      const qx = ty * edge1z - tz * edge1y;
      const qy = tz * edge1x - tx * edge1z;
      const qz = tx * edge1y - ty * edge1x;
      const v = (rayX * qx + rayY * qy + rayZ * qz) * invDeterminant;
      if (v < -INTERSECTION_EPSILON || u + v > 1 + INTERSECTION_EPSILON) continue;
      const distance = (edge2x * qx + edge2y * qy + edge2z * qz) * invDeterminant;
      if (distance < 0 || distance > rayStartRadius) continue;
      if (nearest && distance >= nearest.distance) continue;

      nearest = {
        ref,
        distance,
        barycentric: [1 - u - v, u, v],
      };
    }
    return nearest;
  }

  private createSample(
    hit: TriangleHit,
    dx: number,
    dy: number,
    dz: number,
    rayStartRadius: number,
    output: TerrainSurfaceSample,
  ): TerrainSurfaceSample {
    const chunkIndex = Math.floor(hit.ref / TRIANGLE_REF_STRIDE);
    const faceIndex = hit.ref - chunkIndex * TRIANGLE_REF_STRIDE;
    const chunk = this.chunks[chunkIndex];
    const base = faceIndex * 3;
    const ax = chunk.position.getX(base);
    const ay = chunk.position.getY(base);
    const az = chunk.position.getZ(base);
    const bx = chunk.position.getX(base + 1);
    const by = chunk.position.getY(base + 1);
    const bz = chunk.position.getZ(base + 1);
    const cx = chunk.position.getX(base + 2);
    const cy = chunk.position.getY(base + 2);
    const cz = chunk.position.getZ(base + 2);
    let nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay);
    let ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
    let nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    const invNormalLength = 1 / Math.hypot(nx, ny, nz);
    nx *= invNormalLength;
    ny *= invNormalLength;
    nz *= invNormalLength;
    if (nx * dx + ny * dy + nz * dz < 0) {
      nx = -nx;
      ny = -ny;
      nz = -nz;
    }

    const radius = rayStartRadius - hit.distance;
    output.position[0] = dx * radius; output.position[1] = dy * radius; output.position[2] = dz * radius;
    output.normal[0] = nx; output.normal[1] = ny; output.normal[2] = nz;
    output.triangleRef = hit.ref;
    this.getBiomeWeights(chunk, base, hit.barycentric, output.biomeWeights);
    output.biomeId = this.getBiomeId(chunk, base, hit.barycentric, output.biomeWeights);
    return output;
  }

  private getBiomeId(
    chunk: TerrainChunkData,
    base: number,
    barycentric: [number, number, number],
    interpolatedWeights: [number, number, number, number],
  ): BiomeId {
    const biomeIds = chunk.biomeIds;
    if (biomeIds && !chunk.biomeWeights) {
      const [wa, wb, wc] = barycentric;
      const contributions = new Map<BiomeId, number>();
      for (const [vertex, weight] of [[base, wa], [base + 1, wb], [base + 2, wc]] as const) {
        const id = biomeIds.getX(vertex) as BiomeId;
        contributions.set(id, (contributions.get(id) ?? 0) + weight);
      }
      return [...contributions].sort((left, right) => right[1] - left[1])[0][0];
    }
    if (biomeIds) {
      const [wa, wb, wc] = barycentric;
      const islandWeight = Number(biomeIds.getX(base) === BiomeId.Island) * wa
        + Number(biomeIds.getX(base + 1) === BiomeId.Island) * wb
        + Number(biomeIds.getX(base + 2) === BiomeId.Island) * wc;
      if (islandWeight >= 0.5) return BiomeId.Island;
    }
    const [snow, rock, ice, underwater] = interpolatedWeights;
    return getDominantBiomeId(snow, rock, ice, underwater);
  }

  private getBiomeWeights(
    chunk: TerrainChunkData,
    base: number,
    barycentric: [number, number, number],
    output: [number, number, number, number],
  ): [number, number, number, number] {
    const weights = chunk.biomeWeights;
    if (!weights) { output[0] = 1; output[1] = 0; output[2] = 0; output[3] = 0; return output; }
    const [wa, wb, wc] = barycentric;
    const snow = weights.getX(base) * wa + weights.getX(base + 1) * wb + weights.getX(base + 2) * wc;
    const rock = weights.getY(base) * wa + weights.getY(base + 1) * wb + weights.getY(base + 2) * wc;
    const ice = weights.getZ(base) * wa + weights.getZ(base + 1) * wb + weights.getZ(base + 2) * wc;
    const underwater = weights.getW(base) * wa + weights.getW(base + 1) * wb + weights.getW(base + 2) * wc;
    output[0] = snow; output[1] = rock; output[2] = ice; output[3] = underwater;
    return output;
  }
}

const sharedTerrainSurfaceIndices = new WeakMap<readonly THREE.BufferGeometry[], TerrainSurfaceIndex>();

export function getSharedTerrainSurfaceIndex(geometries: readonly THREE.BufferGeometry[]): TerrainSurfaceIndex {
  let index = sharedTerrainSurfaceIndices.get(geometries);
  if (!index) {
    index = new TerrainSurfaceIndex(geometries);
    sharedTerrainSurfaceIndices.set(geometries, index);
  }
  return index;
}
