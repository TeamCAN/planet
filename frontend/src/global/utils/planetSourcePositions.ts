import * as THREE from 'three';

const sourcePositions = new WeakMap<THREE.Object3D, THREE.Vector3>();

export const getPlanetSourcePosition = (object: THREE.Object3D) => sourcePositions.get(object);

export const setPlanetSourcePosition = (object: THREE.Object3D, position: THREE.Vector3) => {
  sourcePositions.set(object, position);
};
