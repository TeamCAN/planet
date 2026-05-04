import * as THREE from "three";
import { createNoise3D } from "simplex-noise";
import alea from "alea";
import { planetSettings } from "@/features/planet/constants";

export default class Geometry {
  private _planetChunks: THREE.BufferGeometry[] = [];
  private _waterChunks: THREE.BufferGeometry[] = [];
  private _chunkSize = 20;

  get waterGeometry(): THREE.BufferGeometry[] {
    if (this._waterChunks.length === 0) {
      const radius = planetSettings.radius + planetSettings.seaLevel;
      const detail = planetSettings.detail;
      const sphere = new THREE.IcosahedronGeometry(radius, detail);

      const nonIndexed = sphere.index ? sphere.toNonIndexed() : sphere;
      const posAttr = nonIndexed.attributes.position;
      const normalAttr = nonIndexed.attributes.normal;
      const uvAttr = nonIndexed.attributes.uv as THREE.BufferAttribute | undefined;
      const totalVertices = posAttr.count;

      const totalTriangles = totalVertices / 3;
      const trianglesPerChunk = Math.ceil(totalTriangles / this._chunkSize);
      const verticesPerChunk = trianglesPerChunk * 3;

      for (let i = 0; i < this._chunkSize; i++) {
        const start = i * verticesPerChunk;
        const end = Math.min(start + verticesPerChunk, totalVertices);
        if (start >= end) break;

        const chunkGeo = new THREE.BufferGeometry();
        const positions = (posAttr.array as Float32Array).slice(start * 3, end * 3);
        const normals = (normalAttr.array as Float32Array).slice(start * 3, end * 3);

        chunkGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        chunkGeo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));

        if (uvAttr) {
          const uvs = (uvAttr.array as Float32Array).slice(start * 2, end * 2);
          chunkGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
        }

        chunkGeo.computeBoundingSphere();

        this._waterChunks.push(chunkGeo);
      }
    }
    return this._waterChunks;
  }

  get snowyPlanetGeometry(): THREE.BufferGeometry[] {
    if (this._planetChunks.length === 0) {
      const detail = planetSettings.detail; 
      const geo = new THREE.IcosahedronGeometry(planetSettings.radius, detail);

      const nonIndexed = geo.index ? geo.toNonIndexed() : geo;
      const posAttr = nonIndexed.attributes.position;
      const totalVertices = posAttr.count;

      const verticesPerChunk = Math.ceil(totalVertices / this._chunkSize);

      for (let i = 0; i < this._chunkSize; i++) {
        const chunkGeo = new THREE.BufferGeometry();
        const start = i * verticesPerChunk;
        const end = start + verticesPerChunk;

        const positions = (posAttr.array as Float32Array).slice(start * 3, end * 3);
        chunkGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

        this.applyPlanetTerrainNoise(chunkGeo);
        chunkGeo.computeVertexNormals();
        chunkGeo.computeBoundingSphere();

        this.applyColors(chunkGeo);
        
        this._planetChunks.push(chunkGeo)
      }
    }
    return this._planetChunks;
  }

  private applyPlanetTerrainNoise(geo: THREE.BufferGeometry){
    const pos = geo.attributes.position;
    const v = new THREE.Vector3();
    const noise3D = createNoise3D(alea("seed"));

    const mountainCenters = [
      new THREE.Vector3(0, -1, 0).normalize(),
      new THREE.Vector3(1, 0.1, 0).normalize(),
      new THREE.Vector3(-1, -0.2, 0.1).normalize(),
      new THREE.Vector3(0.2, 0.3, 1).normalize(),
      new THREE.Vector3(-0.3, 0.2, -1).normalize(),
      new THREE.Vector3(0.6, -0.6, 0.6).normalize(),
      new THREE.Vector3(-0.5, 0.5, -0.7).normalize(),
    ];

    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      const unitV = v.clone().normalize();

      const warpVector = new THREE.Vector3(
        getFBM(v.x, v.y, v.z, 3, 0.5, 2.0, noise3D),
        getFBM(v.y, v.z, v.x + 10, 3, 0.8, 2.0, noise3D),
        getFBM(v.z, v.x, v.y + 20, 3, 0.1, 2.0, noise3D)
      ).multiplyScalar(0.5); // 왜곡 강도

      const warpedV = v.clone().add(warpVector);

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
        finalElevation = getAdjustedWaterDepth(finalElevation, planetSettings.seaLevel, warpedV, noise3D);
      }

      v.copy(unitV).multiplyScalar(planetSettings.radius + finalElevation);

      pos.setXYZ(i, v.x, v.y, v.z);
    }
  }

  private applyColors(geo: THREE.BufferGeometry) {
    const noise3D = createNoise3D(alea("seed"));
    assignFaceColors(geo, noise3D, planetSettings.radius);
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
  vertex: THREE.Vector3,
  noise3D: (x: number, y: number, z: number) => number
) {
  const depth = seaLevel - baseElevation;
  const steepnessNoise = noise3D(vertex.x * 0.5, vertex.y * 0.5, vertex.z * 0.5);
  const steepness = 1.0 + steepnessNoise * 0.5;
  return seaLevel - Math.pow(depth, steepness) * 2.0;
}

const SNOW_COLOR = new THREE.Color('#f1f5f8');
const ROCK_COLOR = new THREE.Color('#7a7068');
const DIRT_COLOR = new THREE.Color('#95511a');
// const SAND_COLOR = new THREE.Color('#c8b485');

function assignFaceColors(
  geo: THREE.BufferGeometry,
  noise3D: (x: number, y: number, z: number) => number,
  radius: number,
) {
  const pos = geo.attributes.position;
  const normalAttr = geo.attributes.normal;
  const colors = new Float32Array(pos.count * 3);

  const va = new THREE.Vector3();
  const vb = new THREE.Vector3();
  const vc = new THREE.Vector3();
  const centroid = new THREE.Vector3();
  const upUnit = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const color = new THREE.Color();

  // 비인덱스 지오메트리: 정점 3개씩 묶이면 한 페이스
  for (let i = 0; i < pos.count; i += 3) {
    va.fromBufferAttribute(pos, i);
    vb.fromBufferAttribute(pos, i + 1);
    vc.fromBufferAttribute(pos, i + 2);
    centroid.copy(va).add(vb).add(vc).multiplyScalar(1 / 3);

    upUnit.copy(centroid).normalize();
    normal.fromBufferAttribute(normalAttr, i); // 페이스 내 정점은 모두 동일한 페이스 노멀

    const elevation = centroid.length() - radius;
    const slope = 1 - Math.max(0, normal.dot(upUnit)); // 0: 평지, 1: 수직 절벽
    const patch = noise3D(upUnit.x * 2.5, upUnit.y * 2.5, upUnit.z * 2.5);

    if (elevation < planetSettings.seaLevel + 3) {
      color.copy(SNOW_COLOR);
    } else if (slope > 0.15) {
      color.copy(ROCK_COLOR);
    } else if (patch > 0.8 && elevation < 20) {
      color.copy(DIRT_COLOR);
    } else {
      color.copy(SNOW_COLOR);
    }

    const jitter = patch * 0.04;
    const r = color.r + jitter;
    const g = color.g + jitter;
    const b = color.b + jitter;

    for (let j = 0; j < 3; j++) {
      colors[(i + j) * 3 + 0] = r;
      colors[(i + j) * 3 + 1] = g;
      colors[(i + j) * 3 + 2] = b;
    }
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}