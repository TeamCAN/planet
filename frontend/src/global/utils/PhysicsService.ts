import { World, Ray, type Collider, type RigidBody } from "@dimforge/rapier3d-compat";
import * as THREE from "three";

export function createSurfaceQueryContext() {
  return {
    ray: new Ray(new THREE.Vector3(), new THREE.Vector3()),
    hitPoint: new THREE.Vector3(), hitNormal: new THREE.Vector3(),
    timeOfImpact: 0, collider: null as Collider | null,
  };
}

export type SurfaceQueryContext = ReturnType<typeof createSurfaceQueryContext>;

export const PhysicsService = {
  getSurfaceInfoInto: (
    world: World, searchPos: THREE.Vector3, downDirection: THREE.Vector3, searchDistance: number,
    output: SurfaceQueryContext, excludeBody?: RigidBody, filterGroups?: number,
  ) => {
    output.ray.origin = searchPos;
    output.ray.dir = downDirection;
    const hit = world.castRayAndGetNormal(output.ray, searchDistance, true, undefined, filterGroups ?? 0xffffffff, undefined, excludeBody);
    if (!hit) { output.collider = null; return null; }
    output.hitPoint.copy(searchPos).addScaledVector(downDirection, hit.timeOfImpact);
    output.hitNormal.set(hit.normal.x, hit.normal.y, hit.normal.z);
    output.timeOfImpact = hit.timeOfImpact;
    output.collider = hit.collider;
    return output;
  },
  // Casts a ray from origin toward idealTarget; if an obstacle is hit, clamps
  // the returned position just before the obstacle instead of the ideal target.
  clampDistanceByObstacles: (
    world: World,
    origin: THREE.Vector3,
    idealTarget: THREE.Vector3,
    excludeBody?: RigidBody,
    filterGroups?: number
  ) => {
    const direction = new THREE.Vector3().subVectors(idealTarget, origin).normalize();
    const maxDistance = origin.distanceTo(idealTarget);
    const ray = new Ray(origin, direction);

    const hit = world.castRay(ray, maxDistance, true, undefined, filterGroups, undefined, excludeBody);

    if (hit) {
      const adjustedDistance = hit.timeOfImpact * 0.9;
      return origin.clone().add(direction.multiplyScalar(adjustedDistance));
    }

    return idealTarget;
  },

  // Basic wrapper around the physics world's raycast, returning the raw hit result.
  castRay: (
    world: World,
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    maxDistance: number,
    excludeBody?: RigidBody,
    filterGroups?: number
  ) => {
    const ray = new Ray(origin, direction);
    return world.castRay(ray, maxDistance, true, undefined, filterGroups ?? 0xffffffff, undefined, excludeBody);
  },

  // 추후 getSurfaceInfo와 findPlanetSurfaceFromPosition을 하나의 함수로 통합할 필요가 있음. (같은 역할의 함수)
  // Casts a ray downward from searchPos and returns the hit point, surface
  // normal, and distance if it lands on a collider within searchDistance.
  getSurfaceInfo: (
    world: World,
    searchPos: THREE.Vector3,
    downDirection: THREE.Vector3,
    searchDistance: number,
    excludeBody?: RigidBody,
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

  // Casts a ray from objectPosition toward the planet center to find the
  // surface point, then offsets it outward by altitude along the surface normal.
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
