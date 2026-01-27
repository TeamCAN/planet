import { World, Ray } from "@react-three/rapier/node_modules/@dimforge/rapier3d-compat";
import * as THREE from "three";

export const PhysicsService = {
  clampDistanceByObstacles: (
    world: World,
    origin: THREE.Vector3,
    idealTarget: THREE.Vector3,
    excludeBody?: any
  ) => {
    const direction = new THREE.Vector3().subVectors(idealTarget, origin).normalize();
    const maxDistance = origin.distanceTo(idealTarget);
    const ray = new Ray(origin, direction);

    const hit = world.castRay(ray, maxDistance, true, undefined, undefined, undefined, excludeBody);

    if (hit) {
      const adjustedDistance = hit.timeOfImpact * 0.9;
      return origin.clone().add(direction.multiplyScalar(adjustedDistance));
    }
    
    return idealTarget;
  },
};