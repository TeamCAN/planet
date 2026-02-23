import { ThreeRef } from "@/core/traits/ThreeRef";
import { PlanetTransform } from "@/core/traits/PlanetTransform";
import { PhysicsService } from "@/global/utils/PhysicsService";
import { type World } from "koota";
import * as THREE from "three";
import { World as RapierWorld } from "@react-three/rapier/node_modules/@dimforge/rapier3d-compat";

export const updatePlanetSnapSystem = (world: World, rapierWorld: RapierWorld | null) => {
  
  world.query(PlanetTransform, ThreeRef).updateEach(([data, visual]) => {
    const obj = visual as THREE.Object3D;
    if (!obj || !obj.parent) return;

    if (rapierWorld) {
      const expectedPos = PhysicsService.findPlanetSurfaceFromPosition(
        rapierWorld,
        obj.position,
        data.altitude
      );

      if (expectedPos)
        obj.position.copy(expectedPos);
    }
    
    const up = obj.position.clone().normalize();
    obj.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), up);
  });
};
