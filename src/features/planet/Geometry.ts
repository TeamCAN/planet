import * as THREE from "three";
import { createNoise3D } from "simplex-noise";
import alea from "alea";
import { planetSettings } from "@/features/planet/constants";

export default class Geometry {
  private _snowyPlanetGeometry: THREE.BufferGeometry | null = null;

  get snowyPlanetGeometry(): THREE.BufferGeometry {
    if (!this._snowyPlanetGeometry) {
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

      geo.computeVertexNormals();
      this._snowyPlanetGeometry = geo;
    }
    return this._snowyPlanetGeometry;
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