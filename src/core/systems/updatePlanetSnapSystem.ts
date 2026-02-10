import { ThreeRef } from "@/core/traits/ThreeRef";
import { PlanetTransform } from "@/core/traits/PlanetTransform";
import { GeoMathService } from "@/global/utils/GeoMathService";
import { type World } from "koota";
import * as THREE from "three";

export const updatePlanetSnapSystem = (world: World, planetRadius:number) => {
  
  world.query(PlanetTransform, ThreeRef).updateEach(([data, visual]) => {
    const obj = visual as THREE.Object3D;
    if (!obj || !obj.parent) return;

    const currentRadius = planetRadius + data.altitude;
    const expectedPos = GeoMathService.toCartesian(data.lat, data.lon, currentRadius);

    if (obj.position.distanceToSquared(expectedPos) > 0.001) {
      const result = GeoMathService.toSpherical(obj.position);
      data.lat = result.lat;
      data.lon = result.lon;
      obj.position.copy(GeoMathService.toCartesian(data.lat, data.lon, currentRadius));
    } else {
      obj.position.copy(expectedPos);
    }
    
    const up = obj.position.clone().normalize();
    obj.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), up);
  });
};