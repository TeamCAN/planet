import { World, Ray } from "@react-three/rapier/node_modules/@dimforge/rapier3d-compat";
import * as THREE from "three";

export const PhysicsService = {
  clampDistanceByObstacles: (
    world: World,
    origin: THREE.Vector3,
    idealTarget: THREE.Vector3,
    excludeBody?: any,
    filterGroups?: number
  ) => {
    const direction = new THREE.Vector3().subVectors(idealTarget, origin).normalize();
    const maxDistance = origin.distanceTo(idealTarget);
    const ray = new Ray(origin, direction);

    const hit = world.castRay(ray, maxDistance, true, undefined, filterGroups ?? 0xffffffff, undefined, excludeBody);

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
    excludeBody?: any,
    filterGroups?: number
  ) => {
    const ray = new Ray(origin, direction);
    return world.castRay(ray, maxDistance, true, undefined, filterGroups ?? 0xffffffff, undefined, excludeBody);
  },

  // 추후 getSurfaceInfo와 findPlanetSurfaceFromPosition을 하나의 함수로 통합할 필요가 있음. (같은 역할의 함수)
  getSurfaceInfo: (
    world: World,
    searchPos: THREE.Vector3,
    downDirection: THREE.Vector3,
    searchDistance: number,
    excludeBody?: any,
    filterGroups?: number
  ) => {
    const ray = new Ray(searchPos, downDirection);
    const hit = world.castRayAndGetNormal(
      ray,
      searchDistance,
      true,
      undefined,
      filterGroups ?? 0xffffffff,
      undefined,
      excludeBody
    );

    if (hit) {
      const hitPoint = new THREE.Vector3().copy(searchPos).add(downDirection.clone().multiplyScalar(hit.timeOfImpact));
      const hitNormal = new THREE.Vector3(hit.normal.x, hit.normal.y, hit.normal.z);
      return { hitPoint, hitNormal, timeOfImpact: hit.timeOfImpact, collider: hit.collider };
    }
    return null;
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
    }

    return null;
  },
};
