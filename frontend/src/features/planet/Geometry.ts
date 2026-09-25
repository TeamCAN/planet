import * as THREE from "three";
import { planetSettings } from "@/features/planet/constants";
import {
  createTerrainNoise,
  sampleTerrainElevation,
  TERRAIN_ISLAND_ATTRIBUTE,
  type TerrainNoise3D,
  type TerrainSampleMetadata,
} from './terrainElevation';
import {
  BIOME_ATTRIBUTE,
  BIOME_WEIGHT_COUNT,
  BIOME_WEIGHTS_ATTRIBUTE,
  classifyBiome,
  sampleIcePatch,
  writeBiomeWeights,
} from '@/features/biome';
import { splitGeometryIntoSphericalSubchunks } from './sphericalSubchunkGeometry';
import {
  bakePlanetBounceMap,
  type PlanetBounceMapData,
} from './planetBounceMapData';
import {
  buildPlanetColliderTiles,
  type PlanetColliderTile,
} from './planetColliderGeometry';

export type PlanetGeometryProgress = (
  kind: 'terrain' | 'water',
  progress: number,
) => void;

export default class Geometry {
  private static _planetChunks: THREE.BufferGeometry[] = [];
  private static _waterChunks: THREE.BufferGeometry[] = [];
  private static _bounceMapData: PlanetBounceMapData | null = null;
  private static _planetColliderTiles: PlanetColliderTile[] = [];
  private _subchunkDivisions = 2;
  private readonly onProgress?: PlanetGeometryProgress;

  constructor(onProgress?: PlanetGeometryProgress) {
    this.onProgress = onProgress;
  }

  static hydrate(
    planetChunks: THREE.BufferGeometry[],
    waterChunks: THREE.BufferGeometry[],
    bounceMapData: PlanetBounceMapData,
    planetColliderTiles: PlanetColliderTile[],
  ): void {
    Geometry._planetChunks = planetChunks;
    Geometry._waterChunks = waterChunks;
    Geometry._bounceMapData = bounceMapData;
    Geometry._planetColliderTiles = planetColliderTiles;
  }

  get planetColliderTiles(): PlanetColliderTile[] {
    if (Geometry._planetColliderTiles.length === 0) {
      let nextTileId = 0;
      Geometry._planetColliderTiles = this.snowyPlanetGeometry.flatMap((geometry) => {
        const tiles = buildPlanetColliderTiles(geometry, nextTileId);
        nextTileId += tiles.length;
        return tiles;
      });
    }
    return Geometry._planetColliderTiles;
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
      // 물 청크 사이의 면별 조명 단절 방지
      const positions = sphere.getAttribute('position');
      const normals = sphere.getAttribute('normal');
      for (let i = 0; i < positions.count; i++) {
        const x = positions.getX(i);
        const y = positions.getY(i);
        const z = positions.getZ(i);
        const inverseLength = 1 / Math.hypot(x, y, z);
        normals.setXYZ(i, x * inverseLength, y * inverseLength, z * inverseLength);
      }
      normals.needsUpdate = true;

      Geometry._waterChunks.push(...splitGeometryIntoSphericalSubchunks(
        sphere,
        this._subchunkDivisions,
        (progress) => this.onProgress?.('water', progress),
      ));
    }
    return Geometry._waterChunks;
  }

  // 공유 정점 병합, 노이즈 지형 및 biome 가중치 생성, 구형 청크 분할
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
      this.applyBiomeWeights(geo, vertexIds, posToId.size, (progress) => {
        this.onProgress?.('terrain', 0.6 + progress * 0.25);
      });
      Geometry._bounceMapData = bakePlanetBounceMap(geo);
      smoothTerrainNormals(geo, vertexIds, posToId.size);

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
    const noise3D = createTerrainNoise();

    const v = new THREE.Vector3();
    const unitV = new THREE.Vector3();
    const terrainMetadata: TerrainSampleMetadata = { isIsland: false };
    const islandFlags = new Uint8Array(pos.count);

    const edgeLenOnUnit = 1.0515 / (planetSettings.detail + 1); // Three.js detail에 따른 실제 한 변 분할 수 반영
    const jitterMagnitude = edgeLenOnUnit * planetSettings.vertexJitter;

    // 메모이제이션
    const memo = new Int32Array(uniqueCount).fill(-1);
    for (let i = 0; i < pos.count; i++) {
      const id = vertexIds[i];
      const m = memo[id];

      if (m !== -1) {
        pos.setXYZ(i, pos.getX(m), pos.getY(m), pos.getZ(m));
        islandFlags[i] = islandFlags[m];
        continue;
      }
      memo[id] = i;

      v.fromBufferAttribute(pos, i);
      unitV.copy(v).normalize();

      if (jitterMagnitude > 0) {
        applyTangentialJitter(unitV, jitterMagnitude, noise3D);
        v.copy(unitV).multiplyScalar(planetSettings.radius);
      }

      const finalElevation = sampleTerrainElevation(
        unitV.x,
        unitV.y,
        unitV.z,
        noise3D,
        terrainMetadata,
      );
      islandFlags[i] = Number(terrainMetadata.isIsland);

      v.copy(unitV).multiplyScalar(planetSettings.radius + finalElevation);

      pos.setXYZ(i, v.x, v.y, v.z);
      if ((i & 8191) === 0) onProgress?.(i / pos.count);
    }
    geo.setAttribute(TERRAIN_ISLAND_ATTRIBUTE, new THREE.BufferAttribute(islandFlags, 1));
    onProgress?.(1);
  }

  private applyBiomeWeights(
    geo: THREE.BufferGeometry,
    vertexIds: Uint32Array,
    uniqueCount: number,
    onProgress?: (progress: number) => void,
  ) {
    const noise3D = createTerrainNoise();
    assignBiomeWeights(
      geo,
      noise3D,
      planetSettings.radius,
      vertexIds,
      uniqueCount,
      onProgress,
    );
  }
}

function smoothTerrainNormals(
  geo: THREE.BufferGeometry,
  vertexIds: Uint32Array,
  uniqueCount: number,
) {
  const normals = geo.getAttribute('normal');
  const sums = new Float32Array(uniqueCount * 3);

  for (let vertex = 0; vertex < normals.count; vertex++) {
    const offset = vertexIds[vertex] * 3;
    sums[offset] += normals.getX(vertex);
    sums[offset + 1] += normals.getY(vertex);
    sums[offset + 2] += normals.getZ(vertex);
  }

  for (let vertex = 0; vertex < normals.count; vertex++) {
    const offset = vertexIds[vertex] * 3;
    const x = sums[offset];
    const y = sums[offset + 1];
    const z = sums[offset + 2];
    const length = Math.hypot(x, y, z) || 1;
    normals.setXYZ(vertex, x / length, y / length, z / length);
  }
  normals.needsUpdate = true;
}

const _jitterBasisVecYZ = new THREE.Vector3();
const _jitterTangentA = new THREE.Vector3();
const _jitterTangentB = new THREE.Vector3();

function applyTangentialJitter(
  unitV: THREE.Vector3,
  magnitude: number,
  noise3D: TerrainNoise3D,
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

function assignBiomeWeights(
  geo: THREE.BufferGeometry,
  noise3D: TerrainNoise3D,
  radius: number,
  vertexIds: Uint32Array,
  uniqueCount: number,
  onProgress?: (progress: number) => void,
) {
  const pos = geo.attributes.position;
  const normalAttr = geo.attributes.normal;
  const islandAttr = geo.getAttribute(TERRAIN_ISLAND_ATTRIBUTE);
  const numFaces = pos.count / 3;
  const weights = new Uint8Array(pos.count * BIOME_WEIGHT_COUNT);
  const biomeIds = new Uint8Array(pos.count);
  const logicalWeights = new Uint8Array(uniqueCount * BIOME_WEIGHT_COUNT);
  const logicalBiomeIds = new Uint8Array(uniqueCount);
  const logicalNormals = new Float32Array(uniqueCount * 3);
  const sampled = new Uint8Array(uniqueCount);
  const weightSample = new Float32Array(BIOME_WEIGHT_COUNT);
  const position = new THREE.Vector3();
  const upUnit = new THREE.Vector3();
  const normal = new THREE.Vector3();

  for (let face = 0; face < numFaces; face++) {
    const firstVertex = face * 3;
    normal.fromBufferAttribute(normalAttr, firstVertex);
    for (let corner = 0; corner < 3; corner++) {
      const normalOffset = vertexIds[firstVertex + corner] * 3;
      logicalNormals[normalOffset] += normal.x;
      logicalNormals[normalOffset + 1] += normal.y;
      logicalNormals[normalOffset + 2] += normal.z;
    }
    if ((face & 4095) === 0) onProgress?.(0.25 * face / numFaces);
  }

  for (let vertex = 0; vertex < pos.count; vertex++) {
    const logicalId = vertexIds[vertex];
    if (sampled[logicalId] === 0) {
      sampled[logicalId] = 1;
      position.fromBufferAttribute(pos, vertex);
      upUnit.copy(position).normalize();
      const normalOffset = logicalId * 3;
      normal.set(
        logicalNormals[normalOffset],
        logicalNormals[normalOffset + 1],
        logicalNormals[normalOffset + 2],
      ).normalize();

      const elevation = position.length() - radius;
      const slope = 1 - Math.max(0, normal.dot(upUnit));
      const patch = sampleIcePatch(upUnit.x, upUnit.y, upUnit.z, noise3D);
      const sample = {
        elevation,
        slope,
        patch,
        isIsland: islandAttr?.getX(vertex) > 0.5,
      };
      writeBiomeWeights(sample, weightSample, 0);

      const weightOffset = logicalId * BIOME_WEIGHT_COUNT;
      for (let channel = 0; channel < BIOME_WEIGHT_COUNT; channel++) {
        logicalWeights[weightOffset + channel] = Math.round(weightSample[channel] * 255);
      }
      logicalBiomeIds[logicalId] = classifyBiome(sample);
    }
    if ((vertex & 8191) === 0) onProgress?.(0.25 + 0.5 * vertex / pos.count);
  }

  for (let vertex = 0; vertex < pos.count; vertex++) {
    const logicalId = vertexIds[vertex];
    const sourceOffset = logicalId * BIOME_WEIGHT_COUNT;
    const targetOffset = vertex * BIOME_WEIGHT_COUNT;
    for (let channel = 0; channel < BIOME_WEIGHT_COUNT; channel++) {
      weights[targetOffset + channel] = logicalWeights[sourceOffset + channel];
    }
    biomeIds[vertex] = logicalBiomeIds[logicalId];
    if ((vertex & 8191) === 0) onProgress?.(0.75 + 0.25 * vertex / pos.count);
  }

  geo.setAttribute(
    BIOME_WEIGHTS_ATTRIBUTE,
    new THREE.BufferAttribute(weights, BIOME_WEIGHT_COUNT, true),
  );
  geo.setAttribute(BIOME_ATTRIBUTE, new THREE.BufferAttribute(biomeIds, 1));
  onProgress?.(1);
}
