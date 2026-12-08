import * as THREE from 'three';

export interface PlanetInstanceTransform {
  /** Placement id, shared by render and physics so a broken obstacle can be hidden. */
  readonly id?: string;
  readonly position: readonly [number, number, number];
  readonly normal?: readonly [number, number, number];
  readonly rotationY?: number;
  readonly scaleMultiplier?: number | readonly [number, number, number];
}

export interface PlanetInstanceMatrixOptions {
  readonly instances: readonly PlanetInstanceTransform[];
  readonly scale?: number | readonly [number, number, number];
  readonly altitude?: number;
  readonly alignToSurfaceNormal?: boolean;
}

const WORLD_UP = new THREE.Vector3(0, 1, 0);

/** Keeps render instances and their physics proxies on the exact same transform path. */
export function createPlanetInstanceMatrices({
  instances,
  scale = 1,
  altitude = 0,
  alignToSurfaceNormal = false,
}: PlanetInstanceMatrixOptions): THREE.Matrix4[] {
  const position = new THREE.Vector3();
  const radialUp = new THREE.Vector3();
  const placementUp = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const localRotation = new THREE.Quaternion();
  const instanceScale = typeof scale === 'number'
    ? new THREE.Vector3(scale, scale, scale)
    : new THREE.Vector3(scale[0], scale[1], scale[2]);

  return instances.map((instance) => {
    position.fromArray(instance.position);
    radialUp.copy(position).normalize();
    placementUp.copy(radialUp);
    if (alignToSurfaceNormal && instance.normal) {
      placementUp.fromArray(instance.normal).normalize();
      if (placementUp.dot(radialUp) < 0) placementUp.negate();
      placementUp.lerp(radialUp, 0.35).normalize();
    }
    position.addScaledVector(placementUp, altitude);
    quaternion.setFromUnitVectors(WORLD_UP, placementUp);
    if (instance.rotationY) {
      localRotation.setFromAxisAngle(WORLD_UP, instance.rotationY);
      quaternion.multiply(localRotation);
    }
    const resolvedScale = instanceScale.clone();
    if (typeof instance.scaleMultiplier === 'number') {
      resolvedScale.multiplyScalar(instance.scaleMultiplier);
    } else if (instance.scaleMultiplier) {
      resolvedScale.multiply(new THREE.Vector3(...instance.scaleMultiplier));
    }
    return new THREE.Matrix4().compose(position, quaternion, resolvedScale);
  });
}
