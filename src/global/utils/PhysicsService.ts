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

  castRay: (
    world: World,
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    maxDistance: number,
    excludeBody?: any
  ) => {
    const ray = new Ray(origin, direction);
    return world.castRay(ray, maxDistance, true, undefined, undefined, undefined, excludeBody);
  },

  getSurfaceInfo: (
    world: World,
    searchPos: THREE.Vector3,
    downDirection: THREE.Vector3,
    searchDistance: number,
    excludeBody?: any
  ) => {
    const ray = new Ray(searchPos, downDirection);
    const hit = world.castRayAndGetNormal(
      ray,
      searchDistance,
      true,
      undefined,
      undefined,
      undefined,
      excludeBody
    );

    if (hit) {
      const hitPoint = new THREE.Vector3().copy(searchPos).add(downDirection.clone().multiplyScalar(hit.timeOfImpact));
      const hitNormal = new THREE.Vector3(hit.normal.x, hit.normal.y, hit.normal.z);
      return { hitPoint, hitNormal, timeOfImpact: hit.timeOfImpact };
    }
    return null;
  }
};