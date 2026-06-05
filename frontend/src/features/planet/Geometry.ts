import * as THREE from "three";
import { createNoise3D } from "simplex-noise";
import alea from "alea";
import { planetSettings } from "@/features/planet/constants";

export default class Geometry {
  private static _snowyPlanetGeometry: THREE.BufferGeometry | null = null;

  get snowyPlanetGeometry(): THREE.BufferGeometry {
    if (!Geometry._snowyPlanetGeometry) {
      const detail = planetSettings.detail; 
      const geo = new THREE.IcosahedronGeometry(planetSettings.radius, detail);
      const pos = geo.attributes.position;
      const v = new THREE.Vector3();

      const seed = "seed";
      const noise3D = createNoise3D(alea(seed));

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

      // 면 단위 색칠을 위해 비인덱스화 — 각 페이스가 독립 정점 3개를 가짐
      const nonIndexed = geo.index ? geo.toNonIndexed() : geo.clone();
      nonIndexed.computeVertexNormals();
      assignFaceColors(nonIndexed, noise3D, planetSettings.radius);
      Geometry._snowyPlanetGeometry = nonIndexed;
    }
    return Geometry._snowyPlanetGeometry;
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

const SNOW_COLOR = new THREE.Color('#e2e9ef');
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
