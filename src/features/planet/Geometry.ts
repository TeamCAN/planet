import * as THREE from "three";
import { createNoise3D } from "simplex-noise";
import alea from "alea";
import { planetSettings } from "@/features/planet/constants";

export default class Geometry {
  private _snowyPlanetGeometry: THREE.BufferGeometry | null = null;

  // 눈 덮인 행성의 지형
  get snowyPlanetGeometry(): THREE.BufferGeometry {
    if (!this._snowyPlanetGeometry) {
      const detail = 16; 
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

        const baseNoise = getBaseNoise(v, noise3D);

        // 산맥 효과
        const totalElevation = baseNoise + getMountainHeight(mountainCenters, unitV);
        let finalElevation = totalElevation;

        // 수심 증가 효과
        if (finalElevation < planetSettings.seaLevel) {
          finalElevation = getAdjustedWaterDepth(finalElevation, planetSettings.seaLevel, v, noise3D);
        }
        
        v.normalize().multiplyScalar(planetSettings.radius + finalElevation);
        pos.setXYZ(i, v.x, v.y, v.z);
      }

      geo.computeVertexNormals();
      this._snowyPlanetGeometry = geo;
    }
    return this._snowyPlanetGeometry;
  }
}

function getBaseNoise (
  vertex: THREE.Vector3,
  noise3D: (x: number, y: number, z: number) => number,
) {
  let baseNoise = noise3D(
    vertex.x * planetSettings.baseNoiseScale,
    vertex.y * planetSettings.baseNoiseScale,
    vertex.z * planetSettings.baseNoiseScale
  ) * planetSettings.baseNoiseAmplitude;
  baseNoise += noise3D(vertex.x * 0.05, vertex.y * 0.05, vertex.z * 0.05 ) * 3;

  return baseNoise;
}

function getMountainHeight (
  mountainCenters: THREE.Vector3[],
  unitVertex: THREE.Vector3,
) {
  let totalMountainHeight = 0;
  mountainCenters.forEach(peakCenter => {
    const dot = unitVertex.dot(peakCenter);
  
    const weight = Math.max(0, (dot - planetSettings.mountainScaleFactor) / 0.15);
    const peakShape = Math.pow(weight, 12) * planetSettings.mountainHeight;

    totalMountainHeight += peakShape;
  });

  return totalMountainHeight;
}

function getAdjustedWaterDepth (
  baseElevation: number,
  seaLevel: number,
  vertex: THREE.Vector3,
  noise3D: (x: number, y: number, z: number) => number,
) {
  const depth = seaLevel - baseElevation;

  const steepnessNoise = noise3D(
    vertex.x * 0.5, 
    vertex.y * 0.5, 
    vertex.z * 0.5
  ) 

  const steepness = 1.0 + steepnessNoise * 0.5;
  return seaLevel - Math.pow(depth, steepness) * 2.0;
}