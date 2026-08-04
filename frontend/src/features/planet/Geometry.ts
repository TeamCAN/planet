import * as THREE from "three";
import { createNoise3D } from "simplex-noise";
import alea from "alea";
import { planetSettings } from "@/features/planet/constants";
import {
  BIOME_ATTRIBUTE,
  biomeCatalog,
  classifyBiome,
  type BiomeId,
} from '@/features/biome';
import { splitGeometryIntoSphericalSubchunks } from './sphericalSubchunkGeometry';
import {
  bakePlanetBounceMap,
  type PlanetBounceMapData,
} from './planetBounceMapData';

export type PlanetGeometryProgress = (
  kind: 'terrain' | 'water',
  progress: number,
) => void;

export default class Geometry {
  private static _planetChunks: THREE.BufferGeometry[] = [];
  private static _waterChunks: THREE.BufferGeometry[] = [];
  private static _bounceMapData: PlanetBounceMapData | null = null;
  private _subchunkDivisions = 2;
  private readonly onProgress?: PlanetGeometryProgress;

  constructor(onProgress?: PlanetGeometryProgress) {
    this.onProgress = onProgress;
  }

  static hydrate(
    planetChunks: THREE.BufferGeometry[],
    waterChunks: THREE.BufferGeometry[],
    bounceMapData: PlanetBounceMapData,
  ): void {
    Geometry._planetChunks = planetChunks;
    Geometry._waterChunks = waterChunks;
    Geometry._bounceMapData = bounceMapData;
  }

  get planetBounceMapData(): PlanetBounceMapData {
    void this.snowyPlanetGeometry;
    if (!Geometry._bounceMapData) {
      throw new Error('[PlanetBounceMap] map data was not generated');
    }
    return Geometry._bounceMapData;
  }

  // Builds (and caches) the water sphere as a set of chunked BufferGeometries for efficient rendering/culling
  get waterGeometry(): THREE.BufferGeometry[] {
    if (Geometry._waterChunks.length === 0) {
      const radius = planetSettings.radius + planetSettings.seaLevel;
      const detail = planetSettings.detail;
      const sphere = new THREE.IcosahedronGeometry(radius, detail);

      Geometry._waterChunks.push(...splitGeometryIntoSphericalSubchunks(
        sphere,
        this._subchunkDivisions,
        (progress) => this.onProgress?.('water', progress),
      ));
    }
    return Geometry._waterChunks;
  }

  // Builds (and caches) the terrain planet mesh: dedups shared vertices, applies noise-based terrain
  // displacement and biome colors, then splits the result into chunked BufferGeometries
  get snowyPlanetGeometry(): THREE.BufferGeometry[] {
    if (Geometry._planetChunks.length === 0) {
      const detail = planetSettings.detail;
      const geo = new THREE.IcosahedronGeometry(planetSettings.radius, detail);
      this.onProgress?.('terrain', 0.05);
      const pos = geo.attributes.position;
      const N = pos.count;
      const posToId = new Map<string, number>();
      const vertexIds = new Uint32Array(N);
      for (let i = 0; i < N; i++) {
        const key = `${pos.getX(i)},${pos.getY(i)},${pos.getZ(i)}`;
        let id = posToId.get(key);
        if (id === undefined) {
          id = posToId.size;
          posToId.set(key, id);
        }
        vertexIds[i] = id;
        if ((i & 8191) === 0) this.onProgress?.('terrain', 0.05 + 0.15 * i / N);
      }

      this.applyPlanetTerrainNoise(geo, vertexIds, posToId.size, (progress) => {
        this.onProgress?.('terrain', 0.2 + progress * 0.35);
      });
      geo.computeVertexNormals();
      this.onProgress?.('terrain', 0.6);
      this.applyColors(geo, vertexIds, (progress) => {
        this.onProgress?.('terrain', 0.6 + progress * 0.25);
      });
      Geometry._bounceMapData = bakePlanetBounceMap(geo);

      Geometry._planetChunks.push(...splitGeometryIntoSphericalSubchunks(
        geo,
        this._subchunkDivisions,
        (progress) => this.onProgress?.('terrain', 0.85 + progress * 0.15),
      ));

    }
    return Geometry._planetChunks;
  }

  private applyPlanetTerrainNoise(
    geo: THREE.BufferGeometry,
    vertexIds: Uint32Array,
    uniqueCount: number,
    onProgress?: (progress: number) => void,
  ){
    const pos = geo.attributes.position;
    const noise3D = createNoise3D(alea("seed"));

    const v = new THREE.Vector3();
    const unitV = new THREE.Vector3();
    const warpedV = new THREE.Vector3();

    const edgeLenOnUnit = 1.0515 / planetSettings.detail; // icosahedron 기준 4 / sqrt(10 + 2sqrt(5)) = 1.0515..., 정이십면체의 한 변 길이
    const jitterMagnitude = edgeLenOnUnit * planetSettings.vertexJitter;

    const mountainCenters = [
      new THREE.Vector3(0, -1, 0).normalize(),
      new THREE.Vector3(1, 0.1, 0).normalize(),
      new THREE.Vector3(-1, -0.2, 0.1).normalize(),
      new THREE.Vector3(0.2, 0.3, 1).normalize(),
      new THREE.Vector3(-0.3, 0.2, -1).normalize(),
      new THREE.Vector3(0.6, -0.6, 0.6).normalize(),
      new THREE.Vector3(-0.5, 0.5, -0.7).normalize(),
    ];

    // 메모이제이션
    const memo = new Int32Array(uniqueCount).fill(-1);
    for (let i = 0; i < pos.count; i++) {
      const id = vertexIds[i];
      const m = memo[id];

      if (m !== -1) {
        pos.setXYZ(i, pos.getX(m), pos.getY(m), pos.getZ(m));
        continue;
      }
      memo[id] = i;

      v.fromBufferAttribute(pos, i);
      unitV.copy(v).normalize();

      if (jitterMagnitude > 0) {
        applyTangentialJitter(unitV, jitterMagnitude, noise3D);
        v.copy(unitV).multiplyScalar(planetSettings.radius);
      }

      const wx = getFBM(v.x, v.y, v.z, 3, 0.5, 2.0, noise3D) * 0.5;
      const wy = getFBM(v.y, v.z, v.x + 10, 3, 0.8, 2.0, noise3D) * 0.5;
      const wz = getFBM(v.z, v.x, v.y + 20, 3, 0.1, 2.0, noise3D) * 0.5;
      warpedV.set(v.x + wx, v.y + wy, v.z + wz);

      const baseNoise = getFBM(
        warpedV.x * planetSettings.baseNoiseScale,
        warpedV.y * planetSettings.baseNoiseScale,
        warpedV.z * planetSettings.baseNoiseScale,
        5, 0.5, 2.0, noise3D
      ) * planetSettings.baseNoiseAmplitude;

      // 산맥 및 최종 높이 계산
      let finalElevation = baseNoise + getMountainHeight(mountainCenters, unitV);

      // 수심 증가 효과
      if (finalElevation < planetSettings.seaLevel) {
        finalElevation = getAdjustedWaterDepth(finalElevation, planetSettings.seaLevel);
      }

      // ICE 영역
      const icePatch = noise3D(unitV.x * 2.5, unitV.y * 2.5, unitV.z * 2.5);
      const iceMask = THREE.MathUtils.smoothstep(icePatch, 0.4, 0.6);
      finalElevation = THREE.MathUtils.lerp(finalElevation, planetSettings.seaLevel + 0.5, iceMask);

      v.copy(unitV).multiplyScalar(planetSettings.radius + finalElevation);

      pos.setXYZ(i, v.x, v.y, v.z);
      if ((i & 8191) === 0) onProgress?.(i / pos.count);
    }
    onProgress?.(1);
  }

  // Assigns per-face biome colors to the geometry based on elevation/slope/noise
  private applyColors(
    geo: THREE.BufferGeometry,
    vertexIds: Uint32Array,
    onProgress?: (progress: number) => void,
  ) {
    const noise3D = createNoise3D(alea("seed"));
    assignFaceColors(geo, noise3D, planetSettings.radius, vertexIds, onProgress);
  }
}

function getFBM(
  x: number, y: number, z: number,
  octaves: number,
  persistence: number,
  lacunarity: number,
  noise3D: (x: number, y: number, z: number) => number
): number {
  let total = 0;
  let frequency = 1;
  let amplitude = 1;
  let maxValue = 0;

  for (let i = 0; i < octaves; i++) {
    total += noise3D(x * frequency, y * frequency, z * frequency) * amplitude;
    
    maxValue += amplitude;
    amplitude *= persistence;
    frequency *= lacunarity;
  }

  return total / maxValue; // -1 ~ 1 사이 값 반환
}

const _jitterBasisVecYZ = new THREE.Vector3();
const _jitterTangentA = new THREE.Vector3();
const _jitterTangentB = new THREE.Vector3();

function applyTangentialJitter(
  unitV: THREE.Vector3,
  magnitude: number,
  noise3D: (x: number, y: number, z: number) => number,
) {
  // 극점 근처에서 cross product가 0이 되는 걸 피하기 위한 보조축 선택
  const useY = Math.abs(unitV.y) < 0.99;
  _jitterBasisVecYZ.set(0, useY ? 1 : 0, useY ? 0 : 1);
  _jitterTangentA.crossVectors(_jitterBasisVecYZ, unitV).normalize();
  _jitterTangentB.crossVectors(unitV, _jitterTangentA);

  const jA = noise3D(unitV.x * 137.0, unitV.y * 137.0, unitV.z * 137.0);
  const jB = noise3D(unitV.x * 137.0 + 53.1, unitV.y * 137.0 - 17.7, unitV.z * 137.0 + 91.3);

  unitV
    .addScaledVector(_jitterTangentA, jA * magnitude)
    .addScaledVector(_jitterTangentB, jB * magnitude)
    .normalize();
}

// Sums up mountain peak contributions at a vertex based on angular distance to each mountain center
function getMountainHeight(mountainCenters: THREE.Vector3[], unitVertex: THREE.Vector3) {
  let totalMountainHeight = 0;
  mountainCenters.forEach(peakCenter => {
    const dot = unitVertex.dot(peakCenter);
    const weight = Math.max(0, (dot - planetSettings.mountainScaleFactor) / 0.15);
    const peakShape = Math.pow(weight, 12) * planetSettings.mountainHeight;
    totalMountainHeight += peakShape;
  });
  return totalMountainHeight;
}

function getAdjustedWaterDepth(
  baseElevation: number,
  seaLevel: number,
) {
  const depth = seaLevel - baseElevation;
  // 해저의 고도 차이를 일정하게 압축해 인접 정점 사이의 급격한 봉우리를 줄인다.
  return seaLevel - depth * planetSettings.underwaterDepthScale;
}

function assignFaceColors(
  geo: THREE.BufferGeometry,
  noise3D: (x: number, y: number, z: number) => number,
  radius: number,
  vertexIds: Uint32Array,
  onProgress?: (progress: number) => void,
) {
  const pos = geo.attributes.position;
  const normalAttr = geo.attributes.normal;
  const numFaces = pos.count / 3;
  const colors = new Float32Array(pos.count * 3);
  const biomeIds = new Uint8Array(pos.count);

  const va = new THREE.Vector3();
  const vb = new THREE.Vector3();
  const vc = new THREE.Vector3();
  const centroid = new THREE.Vector3();
  const upUnit = new THREE.Vector3();
  const normal = new THREE.Vector3();

  const faceType = new Uint8Array(numFaces);
  const faceJitter = new Float32Array(numFaces);

  // biome color 결정
  for (let f = 0; f < numFaces; f++) {
    const i = f * 3;
    va.fromBufferAttribute(pos, i);
    vb.fromBufferAttribute(pos, i + 1);
    vc.fromBufferAttribute(pos, i + 2);
    centroid.copy(va).add(vb).add(vc).multiplyScalar(1 / 3);

    upUnit.copy(centroid).normalize();
    normal.fromBufferAttribute(normalAttr, i); // 비인덱스: 페이스 내 정점은 동일 노멀

    const elevation = centroid.length() - radius;
    const slope = 1 - Math.max(0, normal.dot(upUnit)); // 0: 평지, 1: 수직 절벽
    const patch = noise3D(upUnit.x * 2.5, upUnit.y * 2.5, upUnit.z * 2.5);

    faceType[f] = classifyBiome({ elevation, slope, patch });

    faceJitter[f] = patch * 0.04;
    if ((f & 4095) === 0) onProgress?.(0.3 * f / numFaces);
  }

  // 인접 face 정보
  const M = 10_000_000; // ID 생성용 충분히 큰 상수
  const edgeMap = new Map<number, number[]>();
  const faceEdgeKeys = new Float64Array(numFaces * 3);

  for (let f = 0; f < numFaces; f++) {
    const i = f * 3;
    const a = vertexIds[i];
    const b = vertexIds[i + 1];
    const c = vertexIds[i + 2];
    const e0 = a < b ? a * M + b : b * M + a;
    const e1 = b < c ? b * M + c : c * M + b;
    const e2 = c < a ? c * M + a : a * M + c;
    const base = f * 3;
    faceEdgeKeys[base] = e0;
    faceEdgeKeys[base + 1] = e1;
    faceEdgeKeys[base + 2] = e2;

    let arr = edgeMap.get(e0);
    if (!arr) { arr = []; edgeMap.set(e0, arr); }
    arr.push(f);
    if ((f & 4095) === 0) onProgress?.(0.3 + 0.3 * f / numFaces);

    arr = edgeMap.get(e1);
    if (!arr) { arr = []; edgeMap.set(e1, arr); }
    arr.push(f);

    arr = edgeMap.get(e2);
    if (!arr) { arr = []; edgeMap.set(e2, arr); }
    arr.push(f);
  }

  // 인접 face color 보정
  const smoothedType = new Uint8Array(faceType);
  const counts = new Uint8Array(biomeCatalog.all.length);

  for (let f = 0; f < numFaces; f++) {
    counts.fill(0);
    let neighbors = 0;
    let matchesSelf = false;
    const myType = faceType[f];

    const base = f * 3;
    for (let k = 0; k < 3; k++) {
      const e = faceEdgeKeys[base + k];
      const faces = edgeMap.get(e);
      if (!faces) continue;
      for (const nf of faces) {
        if (nf === f) continue;
        const nt = faceType[nf];
        counts[nt]++;
        neighbors++;
        if (nt === myType) matchesSelf = true;
      }
    }

    if (neighbors === 0 || matchesSelf) continue;

    let dominant = 0;
    let maxCount = counts[0];
    for (let c = 1; c < counts.length; c++) {
      if (counts[c] > maxCount) {
        maxCount = counts[c];
        dominant = c;
      }
    }
    smoothedType[f] = dominant;
    if ((f & 4095) === 0) onProgress?.(0.6 + 0.25 * f / numFaces);
  }

  // 최종 color 할당
  for (let f = 0; f < numFaces; f++) {
    const i = f * 3;
    const biomeId = smoothedType[f] as BiomeId;
    const c = biomeCatalog.get(biomeId).color;
    const jitter = faceJitter[f];
    const r = c.r + jitter;
    const g = c.g + jitter;
    const b = c.b + jitter;
    for (let j = 0; j < 3; j++) {
      colors[(i + j) * 3 + 0] = r;
      colors[(i + j) * 3 + 1] = g;
      colors[(i + j) * 3 + 2] = b;
      biomeIds[i + j] = biomeId;
    }
    if ((f & 4095) === 0) onProgress?.(0.85 + 0.15 * f / numFaces);
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute(BIOME_ATTRIBUTE, new THREE.BufferAttribute(biomeIds, 1));
  onProgress?.(1);
}
