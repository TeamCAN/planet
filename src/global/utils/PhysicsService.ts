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

  findPlanetSurfaceFromPosition: (
    world: World,
    objectPosition: THREE.Vector3,
    altitude: number,
    planetCenter: THREE.Vector3 = new THREE.Vector3(0, 0, 0)
  ) : THREE.Vector3 | null => {
    // const direction = new THREE.Vector3().subVectors(objectPosition, planetCenter).normalize();
    const direction = objectPosition.clone().normalize().negate();
    const ray = new Ray(objectPosition, direction);
    const maxDistance = objectPosition.distanceTo(planetCenter);

    const hit = world.castRay(ray, maxDistance, false);

    if (hit) {
      const surfacePoint = objectPosition.clone().add(direction.clone().multiplyScalar(hit.timeOfImpact));
      return surfacePoint.clone().add(direction.clone().multiplyScalar(-altitude));
      return surfacePoint;
    }

    return null;
  },
};
