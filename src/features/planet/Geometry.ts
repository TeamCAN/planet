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

        let baseNoise = noise3D(
          v.x * planetSettings.baseNoiseScale,
          v.y * planetSettings.baseNoiseScale,
          v.z * planetSettings.baseNoiseScale
        ) * planetSettings.baseNoiseAmplitude;
        baseNoise += noise3D(v.x * 0.05, v.y * 0.05, v.z * 0.05 ) * 3;

        // 산맥 효과
        let totalMountainHeight = 0;
        mountainCenters.forEach(peakCenter => {
          const dot = unitV.dot(peakCenter);
        
          const weight = Math.max(0, (dot - planetSettings.mountainScaleFactor) / 0.15);
          const peakShape = Math.pow(weight, 12) * planetSettings.mountainHeight;

          totalMountainHeight += peakShape;
        });

        const totalElevation = baseNoise + totalMountainHeight;
        let finalElevation = totalElevation;

        // 해수면 높이
        const seaLevel = planetSettings.seaLevel; 

        if (finalElevation < seaLevel) {
          const depth = seaLevel - finalElevation;

          const steepnessNoise = noise3D(
            v.x * 0.5, 
            v.y * 0.5, 
            v.z * 0.5
          )

          const steepness = 1.0 + steepnessNoise * 0.5;
          finalElevation = seaLevel - Math.pow(depth, steepness) * 2.0;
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
